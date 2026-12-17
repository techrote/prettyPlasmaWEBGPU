import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('..',import.meta.url));
const python=process.env.PYTHON_BIN||'python';
const setup=String.raw`
import errno, hashlib, importlib.util, json, os, tempfile
from pathlib import Path
from unittest import mock
spec=importlib.util.spec_from_file_location('package_evaluator','tools/package-evaluator.py')
package=importlib.util.module_from_spec(spec);spec.loader.exec_module(package)
`;
function run(body){
  const result=spawnSync(python,['-c',setup+body],{cwd:root,encoding:'utf8',timeout:15000});
  assert.equal(result.status,0,result.stdout+result.stderr);
}

test('partial archive or metadata preparation preserves the preceding distribution and removes staging files',()=>{
  run(String.raw`
with tempfile.TemporaryDirectory(prefix='plasma-publish-test-') as temporary:
    root=Path(temporary);output=root/'output';output.mkdir()
    candidate=root/'validated-candidate.zip';candidate.write_bytes(b'complete candidate bytes')
    previous={'prettyPlasmaWEBGPU-evaluator.zip':b'previous complete archive',
              'package.SHA256':b'previous digest\n','identity.json':b'{"head":"previous"}\n'}
    for name,data in previous.items():(output/name).write_bytes(data)
    def unchanged():
        assert set(path.name for path in output.iterdir())==set(previous)
        assert {name:(output/name).read_bytes() for name in previous}==previous
    def partial_copy(source,destination):
        Path(destination).write_bytes(b'partial archive')
        raise OSError(errno.ENOSPC,'injected destination exhaustion')
    with mock.patch.object(package.shutil,'copyfile',side_effect=partial_copy):
        try:package.publish_archive(candidate,output,{'head':'new'})
        except OSError as error:assert error.errno==errno.ENOSPC
        else:raise AssertionError('partial copy unexpectedly succeeded')
    unchanged()
    original_write=Path.write_text
    def partial_identity(path,text,*args,**kwargs):
        if path.name=='identity.json':
            path.write_bytes(b'{')
            raise OSError(errno.ENOSPC,'injected metadata exhaustion')
        return original_write(path,text,*args,**kwargs)
    with mock.patch.object(Path,'write_text',partial_identity):
        try:package.publish_archive(candidate,output,{'head':'new'})
        except OSError as error:assert error.errno==errno.ENOSPC
        else:raise AssertionError('partial metadata unexpectedly succeeded')
    unchanged()
    archive,digest=package.publish_archive(candidate,output,{'head':'new'})
    assert archive.read_bytes()==candidate.read_bytes()
    assert digest==hashlib.sha256(candidate.read_bytes()).hexdigest()
    assert (output/'package.SHA256').read_text()==digest+'  '+archive.name+'\n'
    assert json.loads((output/'identity.json').read_text())=={'head':'new'}
    assert set(path.name for path in output.iterdir())==set(previous)
`);
});

test('publishing replaces an output symlink without writing through it',{
  skip:process.platform==='win32'?'Windows symlink creation needs a separately qualified privilege':false
},()=>{
  run(String.raw`
with tempfile.TemporaryDirectory(prefix='plasma-publish-link-') as temporary:
    root=Path(temporary);output=root/'output';output.mkdir()
    victim=root/'retained.txt';victim.write_bytes(b'keep these bytes')
    candidate=root/'candidate.zip';candidate.write_bytes(b'new archive bytes')
    archive=output/'prettyPlasmaWEBGPU-evaluator.zip';archive.symlink_to(victim)
    package.publish_archive(candidate,output,{'head':'new'})
    assert victim.read_bytes()==b'keep these bytes'
    assert not archive.is_symlink()
    assert archive.read_bytes()==candidate.read_bytes()
`);
});
