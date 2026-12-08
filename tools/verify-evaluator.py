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
    seen = {}
    entries = manifest.get('files')
    if not isinstance(entries, list) or not entries:
        raise ValueError('Missing manifest files')
    for item in entries:
        name = item['path']
        if not isinstance(name, str):
            raise ValueError('Manifest path must be text')
        relative = PurePosixPath(name)
        if (not name or name in seen or relative.is_absolute()
                or '..' in relative.parts or '\\' in name or ':' in name
                or name != relative.as_posix()):
            raise ValueError('Unsafe or duplicate manifest path: ' + str(name))
        seen[name] = item
        file = root.joinpath(*relative.parts)
        if not file.is_file() or file.is_symlink() or root not in file.resolve().parents:
            raise ValueError('Missing or unsafe file: ' + name)
        data = file.read_bytes()
        if len(data) != item['bytes'] or hashlib.sha256(data).hexdigest() != item['sha256']:
            raise ValueError('Content mismatch: ' + name)
    application = next((item for item in entries if item['path'] == 'plasma-chamber-webgpu.html'), None)
    if application is None or application['sha256'] != manifest['source']['applicationSHA256']:
        raise ValueError('Application identity mismatch')
    if 'sourceBundle' in manifest:
        name = manifest['sourceBundle']
        if name != 'source-bundle.json' or name not in seen:
            raise ValueError('Missing canonical source inventory')
        bundle = json.loads((root / name).read_text(encoding='utf-8'))
        if (bundle.get('schema') != 'prettyplasma.source-bundle/1'
                or bundle.get('applicationSHA256') != application['sha256']
                or bundle.get('bytes') != application['bytes']):
            raise ValueError('Canonical bundle application mismatch')
        sources = bundle.get('sources')
        if not isinstance(sources, list) or not sources:
            raise ValueError('Missing canonical source records')
        declared = set()
        for item in sources:
            source_path = item.get('path')
            if (not isinstance(source_path, str) or source_path in declared
                    or not source_path.startswith(('src/', 'models/'))
                    or seen.get(source_path) != item):
                raise ValueError('Canonical source inventory mismatch: ' + str(source_path))
            declared.add(source_path)
        included = {name for name in seen if name.startswith(('src/', 'models/'))}
        if declared != included or 'src/standalone.html' not in declared:
            raise ValueError('Canonical source inventory is incomplete')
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
