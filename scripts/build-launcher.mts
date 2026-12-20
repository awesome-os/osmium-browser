#!/usr/bin/env node
/**
 * @file scripts/build-launcher.mts
 * @description Compiles the pure C11 Osmium Browser launcher with Clang
 * (zero Zig, zero external libraries) and copies `shell/lumi-shell.html` into `dist/bin/`.
 */
import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'launcher', 'osmium_browser_launcher.c');
const outDir = join(root, 'dist', 'bin');
mkdirSync(outDir, { recursive: true });

const platform = process.platform;
const arch = process.arch === 'arm64' ? 'arm64' : 'x64';
const exeName = platform === 'win32'
  ? `osmium-browser-${platform}-${arch}.exe`
  : `osmium-browser-${platform}-${arch}`;
const outPath = join(outDir, exeName);

const compiler = process.env.CC || 'clang';
const flags = [
  '-std=c11',
  '-O2',
  '-Wall',
  '-Wextra',
  '-o',
  outPath,
  src,
  ...(platform === 'win32' ? ['-lshell32'] : []),
];

const res = spawnSync(compiler, flags, { cwd: root, stdio: 'inherit' });
if (res.error) throw new Error(`Failed to run ${compiler}: ${res.error.message}`);
if (res.status !== 0) throw new Error(`Compiler exited with status ${res.status}`);

if (platform !== 'win32') {
  chmodSync(outPath, 0o755);
}

copyFileSync(join(root, 'shell', 'lumi-shell.html'), join(outDir, 'lumi-shell.html'));
const sha256 = createHash('sha256').update(readFileSync(outPath)).digest('hex');

console.log(JSON.stringify({ ok: true, compiler, binary: exeName, platform, arch, sha256 }));
