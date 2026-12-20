/**
 * @file tests/osmium-browser.test.mts
 * @description Verifies standalone `awesome-os/osmium-browser` bundled Lumi shell,
 * C11 launcher sources, inline `<script>` validity, and release metadata.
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

test('C11 launcher source handles --version, --print-shell-path, and --url', () => {
  const cPath = join(root, 'launcher', 'osmium_browser_launcher.c');
  assert.ok(existsSync(cPath), 'missing launcher/osmium_browser_launcher.c');
  const src = readFileSync(cPath, 'utf8');
  assert.match(src, /--version/);
  assert.match(src, /--print-shell-path/);
  assert.match(src, /--url/);
  assert.match(src, /lumi-shell\.html/);
});

test('multi-OS release workflow builds Windows, Linux, and macOS archives with SHA256SUMS', () => {
  const relPath = join(root, '.github', 'workflows', 'release.yml');
  assert.ok(existsSync(relPath), 'missing release workflow');
  const yml = readFileSync(relPath, 'utf8');
  assert.match(yml, /ubuntu-latest/);
  assert.match(yml, /windows-latest/);
  assert.match(yml, /macos-latest/);
  assert.match(yml, /SHA256SUMS\.txt/);
});
