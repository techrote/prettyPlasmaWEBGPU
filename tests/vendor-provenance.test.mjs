import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
const read=path=>fs.readFileSync(new URL('../'+path,import.meta.url),'utf8');
const inventory=JSON.parse(read('docs/XENOFIELD-PROVENANCE.json'));
const source=read(inventory.reviewedLocalVendor.path);

test('the embedded vendor pin and complete reference notices retain their reviewed provenance',()=>{
  assert.ok(source.startsWith('\n/* XenoField 4.4b, '+inventory.upstream.repository+' @ '+inventory.upstream.commit+'\n'));
  const notice=source.slice(source.indexOf('# Third-party notices'),source.indexOf('*/')).trim();
  assert.equal(createHash('sha256').update(notice).digest('hex'),inventory.embeddedNotice.normalizedSHA256);
  assert.equal(inventory.upstream.treeTruncated,false);
});

test('every bundled source marker has an explicit pinned upstream origin without claiming an exact upstream bundle',()=>{
  const markers=[...source.matchAll(/^  \/\/ (src\/[^\n]+)/gm)].map(match=>match[1]);
  assert.deepEqual(markers,inventory.modules.map(record=>record.path));
  assert.equal(new Set(markers).size,markers.length);
  for(const record of inventory.modules){
    assert.match(record.upstreamBlobSHA1,/^[a-f0-9]{40}$/);
    assert.equal(record.url,`https://github.com/${inventory.upstream.repository}/blob/${inventory.upstream.commit}/${record.path}`);
  }
  assert.equal(inventory.buildProvenance.entryPresentInPinnedTree,false);
  assert.equal(inventory.buildProvenance.originalBundleCommand,null);
  assert.equal(inventory.buildProvenance.originalBundlerVersion,null);
});
