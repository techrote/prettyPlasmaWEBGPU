"""Deterministic, offline evaluator packaging with independently checked bytes."""
import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parent.parent


def publish_archive(candidate, output, source):
    """Stage complete output bytes before replacing any existing distribution.

    Each replacement is atomic on the destination filesystem. The three final
    names are not a filesystem transaction; the archive's own manifest remains
    authoritative if a later metadata replacement is interrupted.
    """
    output = Path(output).resolve()
    output.mkdir(parents=True, exist_ok=True)
    name = 'prettyPlasmaWEBGPU-evaluator.zip'
    with tempfile.TemporaryDirectory(prefix='.plasma-publish-', dir=output) as temporary:
        staged = Path(temporary)
        archive = staged / name
        shutil.copyfile(candidate, archive)
        digest = hashlib.sha256(archive.read_bytes()).hexdigest()
        (staged / 'package.SHA256').write_text(digest + '  ' + name + '\n', encoding='utf-8', newline='\n')
        (staged / 'identity.json').write_text(json.dumps(source, indent=2) + '\n', encoding='utf-8', newline='\n')
        for filename in (name, 'package.SHA256', 'identity.json'):
            os.replace(staged / filename, output / filename)
    return output / name, digest


def package(output, allow_dirty=False):
    subprocess.run(['node', str(ROOT / 'tools/build-standalone.mjs'), '--check'], check=True, cwd=ROOT)
    source_bundle = json.loads(subprocess.check_output([
        'node', '--input-type=module', '-e',
        "import {buildStandalone} from './tools/build-standalone.mjs';process.stdout.write(JSON.stringify(buildStandalone().manifest));"
    ], text=True, cwd=ROOT))
    source = json.loads(subprocess.check_output(['node', str(ROOT / 'tools/profile-identity.mjs')], text=True, cwd=ROOT))
    if not allow_dirty and (source['sourceDirty'] is not False or not source['applicationMatchesHead']):
        raise ValueError('Commit the application and canonical source before packaging, or explicitly use --allow-dirty for development.')
    files = {'plasma-chamber-webgpu.html': (ROOT / 'plasma-chamber-webgpu.html').read_bytes(),
             'README-FIRST.md': (ROOT / 'docs/EVALUATOR-QUICKSTART.md').read_bytes(),
             'verify-evaluator.py': (ROOT / 'tools/verify-evaluator.py').read_bytes(),
             '000PLAY.bat': b'@echo off\r\nstart "" "%~dp0plasma-chamber-webgpu.html"\r\n'}
    # Include every canonical input and the dependency-free builder. An extracted
    # evaluator can reproduce its own HTML without a checkout or network access.
    for item in source_bundle['sources']:
        files[item['path']] = (ROOT / item['path']).read_bytes()
    for name in ('build-standalone.mjs', 'sync-embedded.mjs'):
        files['tools/' + name] = (ROOT / 'tools' / name).read_bytes()
    files['source-bundle.json'] = (json.dumps(source_bundle, indent=2, sort_keys=True) + '\n').encode('utf-8')
    for file in sorted((ROOT / 'docs').iterdir()):
        if file.suffix in ('.md', '.json', '.png') or file.name.endswith('.json.gz'):
            files['docs/' + file.name] = file.read_bytes()
    manifest = {'schema': 'prettyplasma.evaluator/1', 'source': source, 'sourceBundle': 'source-bundle.json',
                'files': [{'path': name, 'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest()}
                          for name, data in sorted(files.items())]}
    files['manifest.json'] = (json.dumps(manifest, indent=2, ensure_ascii=False, sort_keys=True) + '\n').encode('utf-8')
    files['SHA256SUMS'] = ''.join(hashlib.sha256(data).hexdigest() + '  ' + name + '\n'
                                 for name, data in sorted(files.items())).encode('utf-8')
    output = Path(output).resolve()
    output.mkdir(parents=True, exist_ok=True)
    archive = output / 'prettyPlasmaWEBGPU-evaluator.zip'
    with tempfile.TemporaryDirectory(prefix='plasma-package-') as temporary:
        temp = Path(temporary)
        candidate = temp / archive.name
        # Fixed entry ordering, metadata and storage method make identical
        # application sources produce identical ZIP bytes on Linux and Windows.
        with zipfile.ZipFile(candidate, 'w', compression=zipfile.ZIP_STORED) as bundle:
            for name, data in sorted(files.items()):
                info = zipfile.ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0))
                info.create_system = 3
                info.external_attr = 0o100644 << 16
                bundle.writestr(info, data)
        extracted = temp / 'extracted'
        with zipfile.ZipFile(candidate) as bundle:
            bundle.extractall(extracted)
        spec = importlib.util.spec_from_file_location('evaluator_verifier', ROOT / 'tools/verify-evaluator.py')
        verifier = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(verifier)
        verifier.verify(extracted)
        if (extracted / 'plasma-chamber-webgpu.html').read_bytes() != files['plasma-chamber-webgpu.html']:
            raise ValueError('Extracted application differs')
        archive, digest = publish_archive(candidate, output, source)
    print('PASS packaged and independently verified', len(manifest['files']), 'files')
    print(digest, archive.name)
    return archive


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, default=ROOT / 'dist')
    parser.add_argument('--allow-dirty', action='store_true', help='Label and package uncommitted development sources.')
    args = parser.parse_args()
    package(args.output, args.allow_dirty)
