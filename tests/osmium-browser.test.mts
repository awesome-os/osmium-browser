/**
 * @file tests/osmium-browser.test.mts
 * @description Verifies standalone `awesome-os/osmium-browser` native
 * `cap-chromium-content` host contract (zero CDP wrapper, zero //chrome bloat),
 * bundled Lumi shell, CAS/manifest files, and multi-OS release workflow.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  ChecksumMismatchError,
  RuntimeNotInstalledError,
  assertArchiveChecksum,
  buildLumiLaunchSpec,
  computeFileSha256,
  launchLumiShell,
  loadRuntimeManifest,
  requireSectiumExecutable,
  verifyArchiveChecksum,
} from '../src/runtime.mts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

test('bundled Lumi shell HTML exists and contains valid inline script', () => {
  const shellPath = join(root, 'shell', 'lumi-shell.html');
  assert.ok(existsSync(shellPath), 'missing shell/lumi-shell.html');
  const html = readFileSync(shellPath, 'utf8');
  assert.match(html, /<!doctype html>/i);
  assert.match(html, /Lumi Virtual Frames/);
  assert.match(html, /sectium:\/\/newtab/);

  const match = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(match, 'missing inline script');
  assert.doesNotThrow(() => new Function(match[1]!));
});

test('bundle/ includes capability manifest, prebuilt manifest, OCI-CAS manifest, and assets', () => {
  for (const rel of [
    'bundle/manifest.json',
    'bundle/prebuilt/manifest',
    'bundle/cas/oci-image-manifest.json',
    'bundle/assets/lumi.svg',
    'bundle/assets/lumi-white-dragon.svg',
    'bundle/assets/atlaskv-search.js',
    'bundle/assets/tab-layout.js',
  ]) {
    assert.ok(existsSync(join(root, rel)), `missing ${rel}`);
  }
});

test('C11 host directly loads cap-chromium-content, cap-skia, and cap-dawn ABI libs (no CDP wrapper)', () => {
  const cPath = join(root, 'launcher', 'osmium_browser_launcher.c');
  const src = readFileSync(cPath, 'utf8');
  assert.match(src, /libawesome_chromium_content_abi/);
  assert.match(src, /libawesome_skia_abi/);
  assert.match(src, /libawesome_dawn_abi/);
  assert.match(src, /awesome_content_requires_chrome_bloat/);
  assert.match(src, /--verify-content-abi/);
  assert.doesNotMatch(src, /msedge\.exe/i);
  assert.doesNotMatch(src, /--app=/);
});

test('multi-OS release workflow compiles all 3 shared ABI libs and publishes SHA256SUMS', () => {
  const yml = readFileSync(join(root, '.github', 'workflows', 'release.yml'), 'utf8');
  assert.match(yml, /awesome-os\/cap-chromium-content/);
  assert.match(yml, /awesome-os\/cap-skia/);
  assert.match(yml, /awesome-os\/cap-dawn/);
  assert.match(yml, /--verify-content-abi/);
  assert.match(yml, /SHA256SUMS\.txt/);
});

test('runtime-manifest.json pins v0.4.0-runtime Sectium assets and cap-electron commit', () => {
  const manifest = loadRuntimeManifest();
  assert.equal(manifest.schemaVersion, 1);
  assert.equal(manifest.releaseTag, 'v0.4.0-runtime');
  assert.equal(manifest.lumiShell, 'shell/lumi-shell.html');

  assert.equal(manifest.capElectron.repo, 'awesome-os/cap-electron');
  assert.equal(manifest.capElectron.commit, '110dfed2daecc56ac26f984bed427b90a2455edf');
  assert.equal(manifest.capElectron.version, '0.0.0-t5f698651.a6393564.8aa131ce.0');

  const win = manifest.runtimes['win32-x64'];
  assert.equal(win.asset, 'sectium-runtime-win32-x64.tar.gz');
  assert.equal(win.sizeBytes, 521433587);
  assert.equal(win.sha256, 'b595f4b71770c86877d1aa988448d638ddfd59dcb6701c032c9fe1b35a2fbf4e');
  assert.equal(win.executable, 'sectium.exe');
  assert.equal(
    win.url,
    'https://github.com/awesome-os/osmium-browser/releases/download/v0.4.0-runtime/sectium-runtime-win32-x64.tar.gz'
  );

  const linux = manifest.runtimes['linux-x64'];
  assert.equal(linux.asset, 'sectium-runtime-linux-x64.tar.gz');
  assert.equal(linux.sizeBytes, 254728958);
  assert.equal(linux.sha256, 'a4afdd821c35bb949be310fd07c018e8c2d505f3f149a231c0558827520874c4');
  assert.equal(linux.executable, 'chrome');
  assert.equal(
    linux.url,
    'https://github.com/awesome-os/osmium-browser/releases/download/v0.4.0-runtime/sectium-runtime-linux-x64.tar.gz'
  );
});

test('SHA-256 archive verification passes on match and throws on mismatch', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'osmium-sha-test-'));
  try {
    const file = join(dir, 'sample.tar.gz');
    const payload = Buffer.from('sectium-runtime-test-payload');
    writeFileSync(file, payload);
    const expected = createHash('sha256').update(payload).digest('hex');

    assert.equal(await computeFileSha256(file), expected);

    const okResult = await verifyArchiveChecksum(file, `sha256:${expected.toUpperCase()}`);
    assert.equal(okResult.ok, true);
    assert.equal(okResult.actual, expected);

    const asserted = await assertArchiveChecksum(file, expected);
    assert.equal(asserted.ok, true);

    const bad = await verifyArchiveChecksum(file, '0'.repeat(64));
    assert.equal(bad.ok, false);
    await assert.rejects(() => assertArchiveChecksum(file, '0'.repeat(64)), ChecksumMismatchError);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('requireSectiumExecutable throws RuntimeNotInstalledError with download info when missing', () => {
  const emptyDir = mkdtempSync(join(tmpdir(), 'osmium-missing-rt-'));
  try {
    assert.throws(
      () =>
        requireSectiumExecutable({
          platformKey: 'linux-x64',
          runtimeDir: emptyDir,
          env: {},
        }),
      (err: unknown) => {
        assert.ok(err instanceof RuntimeNotInstalledError);
        assert.match(err.message, /sectium-runtime-linux-x64\.tar\.gz/);
        assert.match(err.message, /a4afdd821c35bb949be310fd07c018e8c2d505f3f149a231c0558827520874c4/);
        assert.match(err.message, /v0\.4\.0-runtime/);
        return true;
      }
    );
  } finally {
    rmSync(emptyDir, { recursive: true, force: true });
  }
});

test('buildLumiLaunchSpec and dryRun launch target sectium/chrome with lumi-shell.html and cap-electron', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'osmium-launch-test-'));
  try {
    const fakeBin = join(dir, 'sectium.exe');
    writeFileSync(fakeBin, 'stub');

    const spec = await buildLumiLaunchSpec({
      platformKey: 'win32-x64',
      runtimeDir: dir,
      env: { SECTIUM_BIN: fakeBin },
      archivePath: fakeBin,
    }).catch((err) => {
      // archivePath checksum should fail because fakeBin does not match release tarball hash
      assert.ok(err instanceof ChecksumMismatchError);
      return null;
    });
    assert.equal(spec, null);

    const { spec: launchSpec, child } = await launchLumiShell({
      platformKey: 'win32-x64',
      runtimeDir: dir,
      env: { SECTIUM_BIN: fakeBin },
      headless: true,
      dryRun: true,
    });
    assert.equal(child, undefined);
    assert.equal(launchSpec.executable, fakeBin);
    assert.equal(launchSpec.executableSource, 'env');
    assert.match(launchSpec.shellUrl, /^file:\/\/\/.*shell\/lumi-shell\.html$/);
    assert.ok(launchSpec.args.includes('--headless=new'));
    assert.ok(launchSpec.args.includes(launchSpec.shellUrl));
    assert.equal(launchSpec.capElectron.pin.commit, '110dfed2daecc56ac26f984bed427b90a2455edf');
    assert.equal(launchSpec.env.OSMIUM_RELEASE_TAG, 'v0.4.0-runtime');
    assert.doesNotMatch(launchSpec.executable, /msedge|xdg-open|powershell/i);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
