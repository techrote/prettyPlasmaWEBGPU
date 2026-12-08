"""Verify an extracted evaluator against its manifest using Python's stdlib."""
import hashlib
import json
from pathlib import Path, PurePosixPath
import sys


def verify(directory):
    root = Path(directory).resolve()
    manifest = json.loads((root / 'manifest.json').read_text(encoding='utf-8'))
    if manifest.get('schema') != 'prettyplasma.evaluator/1':
        raise ValueError('Unsupported evaluator manifest')
    seen = set()
    entries = manifest.get('files')
    if not isinstance(entries, list) or not entries:
        raise ValueError('Missing manifest files')
    for item in entries:
        name = item['path']
        relative = PurePosixPath(name)
        if (not isinstance(name, str) or name in seen or relative.is_absolute()
                or '..' in relative.parts or '\\' in name or ':' in name
                or name != relative.as_posix()):
            raise ValueError('Unsafe or duplicate manifest path: ' + str(name))
        seen.add(name)
        file = root.joinpath(*relative.parts)
        if not file.is_file() or file.is_symlink() or root not in file.resolve().parents:
            raise ValueError('Missing or unsafe file: ' + name)
        data = file.read_bytes()
        if len(data) != item['bytes'] or hashlib.sha256(data).hexdigest() != item['sha256']:
            raise ValueError('Content mismatch: ' + name)
    application = next((item for item in entries if item['path'] == 'plasma-chamber-webgpu.html'), None)
    if application is None or application['sha256'] != manifest['source']['applicationSHA256']:
        raise ValueError('Application identity mismatch')
    return manifest


if __name__ == '__main__':
    try:
        manifest = verify(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).parent)
        print('PASS', len(manifest['files']), 'files; source', manifest['source']['head'])
        if manifest['source'].get('sourceDirty'):
            print('Development snapshot: source differed from its recorded commit.')
    except (OSError, ValueError, KeyError, TypeError) as error:
        print('VERIFICATION FAILED:', error, file=sys.stderr)
        sys.exit(1)
