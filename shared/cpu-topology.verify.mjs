import assert from 'node:assert/strict';
import { appleSiliconPerformanceCores, whisperThreadCount } from './cpu-topology.mjs';

const fake = (value) => (name) => (name === 'hw.perflevel0.physicalcpu' ? value : null);
assert.equal(appleSiliconPerformanceCores({ platform: 'darwin', arch: 'arm64', read: fake(12) }), 12);
assert.equal(appleSiliconPerformanceCores({ platform: 'darwin', arch: 'x64', read: fake(12) }), null);
assert.equal(appleSiliconPerformanceCores({ platform: 'linux', arch: 'arm64', read: fake(12) }), null);
assert.equal(appleSiliconPerformanceCores({ platform: 'darwin', arch: 'arm64', read: fake(null) }), null);

assert.equal(whisperThreadCount({ performanceCores: 4 }), 4);
assert.equal(whisperThreadCount({ performanceCores: 12 }), 8);
assert.equal(whisperThreadCount({ performanceCores: 1 }), 2);
assert.equal(whisperThreadCount({ performanceCores: null }), 8);

if (process.platform === 'darwin' && process.arch === 'arm64') {
  const live = appleSiliconPerformanceCores();
  assert.ok(live === null || (Number.isSafeInteger(live) && live > 0), `unexpected P-core count ${live}`);
}
console.log('cpu-topology.verify: Apple Silicon P-core sizing OK');
