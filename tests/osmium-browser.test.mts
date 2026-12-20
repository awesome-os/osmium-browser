/**
 * @file tests/osmium-browser.test.mts
 * @description Verifies standalone `awesome-os/osmium-browser` bundled Lumi shell,
 * C11 standalone app-window launcher, CAS/manifest bundle files, and release workflow.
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

test('C11 launcher opens a dedicated --app window with isolated --user-data-dir', () => {
  const cPath = join(root, 'launcher', 'osmium_browser_launcher.c');
  const src = readFileSync(cPath, 'utf8');
  assert.match(src, /--app=/);
  assert.match(src, /--user-data-dir=/);
  assert.match(src, /--print-manifest/);
  assert.match(src, /_POSIX_C_SOURCE/);
});

test('multi-OS release workflow builds Windows, Linux, and macOS archives with SHA256SUMS', () => {
  const yml = readFileSync(join(root, '.github', 'workflows', 'release.yml'), 'utf8');
  assert.match(yml, /ubuntu-latest/);
  assert.match(yml, /windows-latest/);
  assert.match(yml, /macos-latest/);
  assert.match(yml, /SHA256SUMS\.txt/);
});
