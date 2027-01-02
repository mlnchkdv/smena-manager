import test from 'node:test';
import assert from 'node:assert/strict';
import { folderExposure, destinations, protectDestination, destinationConsent } from '../../src/server/public-destination.js';
import { publicLinksRegistry } from '../../src/server/public-links-registry.js';
const folders = [{ id: 'p' }, { id: 'a', parentId: 'p' }];
const data = {
  knowledgeFolders: folders,
  knowledgeNotes: [{ id: 'note', folderId: 'a' }],
  projects: [{ id: 'proj', fileFolders: folders }],
  files: [{ id: 'doc', folderId: 'a', project: 'proj' }],
};
test('folder consent covers direct and inherited links, expires on access changes and never returns a URL', async t => {
  const [file, note] = destinations({}, data);
  assert.equal(destinations(data, data).length, 0);
  for (const target of [file, note]) {
    const link = { ...target, id: 'secret', targetId: 'p' };
    const proof = folderExposure(data, target, [link]);
    assert.match(proof, /^[a-f0-9]{64}$/);
    assert.equal(folderExposure(data, target, [{ ...link, revokedAt: 'now' }]), null);
    assert.equal(folderExposure(data, target, [{ ...link, expiresAt: '2000-01-01' }]), null);
    assert.notEqual(folderExposure(data, target, [link, { ...link, id: 'second', targetId: 'a' }]), proof);
  }
  const records = [{ ...file, id: 'fileLink' }];
  t.mock.method(publicLinksRegistry, 'withFolderLinks', (_, fn) => fn(records));
  let writes = 0;
  const save = proof => destinationConsent({ method: 'POST', get: () => proof }, null, () => protectDestination({}, data, () => ++writes));
  await assert.rejects(save(''), { statusCode: 428 });
  const proof = folderExposure(data, file, records);
  await save(proof);
  records.push({ ...file, id: 'other' });
  await assert.rejects(save(proof), { statusCode: 428 });
  assert.equal(writes, 1);
});
