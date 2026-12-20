/**
 * @file tests/osmium-browser.test.mts
 * @description Verifies standalone `awesome-os/osmium-browser` native
 * `cap-chromium-content` host contract (zero CDP wrapper, zero //chrome bloat),
 * bundled Lumi shell, CAS/manifest files, and multi-OS release workflow.
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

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
