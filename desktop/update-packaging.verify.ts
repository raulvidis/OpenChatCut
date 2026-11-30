import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

interface PublishConfig {
  provider?: string;
  owner?: string;
  repo?: string;
  channel?: string;
}

interface BuilderConfig {
  publish?: PublishConfig[];
  mac?: { target?: Array<string | { target: string; arch: string[] }> };
  files?: string[];
}

async function configFor(target: string): Promise<BuilderConfig> {
  // Query isolation is intentional: the config reads CC_EB_TARGET once at module evaluation.
  process.env.CC_EB_TARGET = target;
  const moduleUrl = new URL(`../config/electron-builder.config.mjs?target=${target}`, import.meta.url);
  const loaded = await import(moduleUrl.href) as { default: BuilderConfig };
  return loaded.default;
}

const arm64 = await configFor('darwin-arm64');
assert.deepEqual(arm64.publish, [{
  provider: 'github',
  owner: '0xsline',
  repo: 'OpenChatCut',
  channel: 'latest-arm64',
}]);
assert.deepEqual(
  arm64.mac?.target,
  [{ target: 'dmg', arch: ['arm64'] }, { target: 'zip', arch: ['arm64'] }],
  'macOS updates need an arm64 zip artifact in addition to the DMG, and never x64/universal builds',
);
// Both main-process bundles have to ship: the entry imports ./app-main.mjs
// dynamically, so a package with only the entry fails every launch.
for (const bundle of ['desktop-dist/main.mjs', 'desktop-dist/app-main.mjs', 'desktop-dist/preload.cjs']) {
  assert.ok(arm64.files?.includes(bundle), `packages must ship ${bundle}`);
}
assert.ok(arm64.files?.includes('desktop-dist/native-asr-worker.mjs'));
assert.ok(arm64.files?.includes('desktop-dist/native-semantic-worker.mjs'));
assert.ok(arm64.files?.includes('desktop-dist/native-clap-worker.mjs'));
assert.ok(arm64.files?.includes('desktop-dist/native-rhythm-worker.mjs'));
assert.equal(
  arm64.files?.includes('!node_modules/onnxruntime-node/bin/napi-v6/darwin/arm64/**'),
  false,
  'the target ONNX Runtime binary must remain packaged',
);
assert.ok(
  arm64.files?.includes('!node_modules/onnxruntime-node/bin/napi-v6/win32/x64/**'),
  'foreign ONNX Runtime binaries must be excluded',
);

// Apple Silicon is the only packaged target: foreign targets must be rejected outright.
for (const foreign of ['darwin-x64', 'win32-x64', 'linux-x64', 'linux-arm64']) {
  await assert.rejects(configFor(foreign), /only darwin-arm64/, `${foreign} packaging must be rejected`);
}
for (const foreign of ['darwin/x64', 'win32/arm64', 'win32/x64', 'linux/arm64', 'linux/x64']) {
  assert.ok(
    arm64.files?.includes(`!node_modules/onnxruntime-node/bin/napi-v6/${foreign}/**`),
    `foreign ONNX Runtime ${foreign} must be excluded`,
  );
}
for (const foreign of ['darwin-x64', 'windows-x64', 'linux-arm64', 'linux-x64']) {
  assert.ok(arm64.files?.includes(`!node_modules/sqlite-vec-${foreign}/**`), `sqlite-vec-${foreign} must be excluded`);
}
assert.equal(arm64.files?.includes('!node_modules/sqlite-vec-darwin-arm64/**'), false);
assert.equal(arm64.files?.includes('!node_modules/@remotion/compositor-darwin-arm64/**'), false);
assert.ok(arm64.files?.includes('!node_modules/@remotion/compositor-darwin-x64/**'));
assert.equal((arm64 as { win?: unknown }).win, undefined, 'no Windows packaging config');
assert.equal((arm64 as { linux?: unknown }).linux, undefined, 'no Linux packaging config');

const packageJson = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')) as {
  scripts: Record<string, string>;
  devDependencies: Record<string, string>;
};
assert.equal(
  packageJson.devDependencies['electron-builder'],
  '26.15.7',
  'Windows NSIS packaging must retain the BCJ extraction fix shipped in electron-builder 26.15.6+',
);
assert.match(
  packageJson.scripts['desktop:build:main'],
  /native-rhythm-worker\.ts.*native-rhythm-worker\.mjs/,
  'desktop build must bundle the native rhythm utility process',
);
assert.match(packageJson.scripts['desktop:dist'], /--mac --arm64/, 'arm64 packaging must build every configured mac target');
assert.doesNotMatch(packageJson.scripts['desktop:dist'], /--mac dmg/, 'mac packaging must not suppress update zip metadata');
for (const removed of ['desktop:dist:mac-x64', 'desktop:dist:win', 'desktop:dist:linux']) {
  assert.equal(packageJson.scripts[removed], undefined, `${removed} must not exist: Apple Silicon is the only target`);
}
assert.match(
  packageJson.scripts['desktop:dist'],
  /--config config\/electron-builder\.config\.mjs/,
  'macOS packaging must pass the categorized electron-builder config path',
);

const workflow = await readFile(new URL('../.github/workflows/desktop.yml', import.meta.url), 'utf8');
assert.ok(workflow.includes('release/latest-arm64-mac.yml'), 'desktop jobs must upload latest-arm64-mac.yml');
assert.doesNotMatch(workflow, /desktop:dist:(?:mac-x64|win|linux)|windows-latest|macos-15-intel/, 'only Apple Silicon is packaged');
assert.doesNotMatch(workflow, /release\/\*\.yml/, 'debug YAML must not leak into release artifacts');
assert.match(workflow, /EXPECTED_VERSION="\$\{GITHUB_REF_NAME#v\}"/, 'release gate must derive its package version');
assert.match(workflow, /release\/\*\.blockmap/, 'desktop jobs must upload differential download metadata');
assert.match(workflow, /-name '\*\.zip'.* = 1/, 'release aggregation must retain the macOS update archive');
assert.ok(
  workflow.includes('release-files/OpenChatCut-${EXPECTED_VERSION}-arm64.zip.blockmap'),
  'release gate must require arm64.zip.blockmap',
);
assert.match(workflow, /test -f release-files\/latest-arm64-mac\.yml/);
assert.match(workflow, /release-files\/\*/, 'GitHub Release must publish installers and update metadata together');

assert.doesNotMatch(
  workflow,
  /find release -type d -name OpenChatCut\.app|(?:mac|win|linux)-unpacked\b/,
  'desktop smoke tests must never launch unpacked electron-builder output',
);
assert.equal(
  workflow.match(/CC_SMOKE: '1'/g)?.length,
  1,
  'every shipped desktop artifact must run the application smoke contract',
);
assert.equal(
  workflow.match(/CC_SMOKE_RENDER: '1'/g)?.length,
  1,
  'every shipped desktop artifact must run the render smoke contract',
);
assert.match(workflow, /hdiutil attach[\s\S]*?"\$\{dmgs\[0\]\}"/, 'macOS smoke must mount the generated DMG');
assert.match(
  workflow,
  /"\$mounted_app\/Contents\/MacOS\/OpenChatCut"/,
  'macOS smoke must launch the app from the mounted DMG',
);
assert.match(workflow, /unzip -tq "\$\{zips\[0\]\}"/, 'macOS smoke must validate the generated update ZIP');
assert.match(
  workflow,
  /OpenChatCut\.app\/Contents\/MacOS\/OpenChatCut/,
  'macOS update ZIP must contain the application executable',
);
assert.match(
  workflow,
  /OpenChatCut\.app\/Contents\/Frameworks\/Electron Framework\.framework\/Versions\/A\/Electron Framework/,
  'macOS update ZIP must contain the Electron runtime',
);
assert.match(
  workflow,
  /render_runtime="OpenChatCut\.app\/Contents\/Resources\/chrome-headless-shell\//,
  'macOS update ZIP must contain the packaged render runtime',
);
for (const smokeName of [
  'Smoke test macOS distribution',
]) {
  const smokeIndex = workflow.indexOf(`- name: ${smokeName}`);
  const artifactIndex = workflow.indexOf('- uses: actions/upload-artifact@v7');
  assert.ok(smokeIndex >= 0 && smokeIndex < artifactIndex, `${smokeName} must gate artifact publication`);
}

const draftIndex = workflow.indexOf('- name: Create or reuse draft release');
const uploadIndex = workflow.indexOf('- name: Upload and verify release assets');
const publishIndex = workflow.indexOf('- name: Publish verified draft');
assert.ok(
  draftIndex >= 0 && draftIndex < uploadIndex && uploadIndex < publishIndex,
  'release workflow must create a draft, verify uploaded assets, then publish in that order',
);
assert.match(
  workflow,
  /gh release create[\s\S]*?--draft; then/,
  'new GitHub Releases must begin as drafts',
);
assert.match(
  workflow,
  /if \[\[ "\$is_draft" != "true" \]\]; then[\s\S]*?already public/,
  'release retries must reject an existing public release',
);
assert.match(
  workflow,
  /gh release upload[\s\S]*?release-files\/\*[\s\S]*?--clobber; then/,
  'draft retries must replace partial or stale copies of expected assets',
);
assert.match(workflow, /sha256sum "\$asset"/, 'release verification must hash each local asset');
assert.match(
  workflow,
  /gh release view "\$GITHUB_REF_NAME"[\s\S]*?--json isDraft,assets/,
  'draft asset verification must use the release command that can read draft releases',
);
assert.match(
  workflow,
  /\.assets\[\] \| \[\.name, \(\.digest \/\/ ""\)\]/,
  'release verification must read back every remote asset name and digest',
);
assert.match(
  workflow,
  /cmp -s "\$local_manifest" "\$remote_manifest"/,
  'remote asset names and SHA-256 digests must exactly match the local manifest',
);
assert.ok(
  workflow.indexOf('--draft=false') > publishIndex,
  'the verified draft must be published only in the final release step',
);

console.log('update-packaging.verify: per-architecture channels and release metadata contract OK');
