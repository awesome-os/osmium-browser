#!/usr/bin/env node
/**
 * @file scripts/build-launcher.mts
 * @description Compiles the pure C11 Osmium Browser native host AND the 3
 * Awesome-OS shared ABI libraries (`cap-chromium-content`, `cap-skia`, `cap-dawn`)
 * using Clang directly (zero Zig, zero CDP wrapper, zero host-browser dependency).
 */
import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'dist', 'bin');
mkdirSync(outDir, { recursive: true });

const platform = process.platform;
const arch = process.arch === 'arm64' ? 'arm64' : 'x64';
const compiler = process.env.CC || 'clang';
const libExt = platform === 'win32' ? '.dll' : platform === 'darwin' ? '.dylib' : '.so';

function resolveShardSrc(repoDirName: string, relFile: string): string {
  const candidates = [
    join(root, '.caps', repoDirName, relFile),
    join(root, '..', repoDirName, relFile),
  ];
  for (const c of candidates) {
    if (existsSync(c)) return c;
  }
  throw new Error(`Missing native shard source: ${repoDirName}/${relFile} (checked .caps/ and ../)`);
}

function compileSharedLib(name: string, srcPath: string) {
  const outFile = `${name}${libExt}`;
  const outPath = join(outDir, outFile);
  const flags = [
    '-std=c11',
    '-O3',
    ...(platform === 'win32' ? ['-Wl,--export-all-symbols'] : ['-fPIC']),
    '-shared',
    '-Wall',
    '-Wextra',
    '-o',
    outPath,
    srcPath,
  ];
  const res = spawnSync(compiler, flags, { cwd: root, stdio: 'inherit' });
  if (res.error) throw new Error(`Failed to run ${compiler}: ${res.error.message}`);
  if (res.status !== 0) throw new Error(`Shared lib build failed for ${name} (exit ${res.status})`);
  return {
    file: outFile,
    sha256: createHash('sha256').update(readFileSync(outPath)).digest('hex'),
  };
}

const libs = [
  compileSharedLib('libawesome_chromium_content_abi', resolveShardSrc('cap-chromium-content', 'native/content_abi_shard.c')),
  compileSharedLib('libawesome_skia_abi', resolveShardSrc('cap-skia', 'native/skia_abi_shard.c')),
  compileSharedLib('libawesome_dawn_abi', resolveShardSrc('cap-dawn', 'native/dawn_abi_shard.c')),
];

const exeName = platform === 'win32'
  ? `osmium-browser-${platform}-${arch}.exe`
  : `osmium-browser-${platform}-${arch}`;
const outPath = join(outDir, exeName);
const src = join(root, 'launcher', 'osmium_browser_launcher.c');
const exeFlags = [
  '-std=c11',
  '-O2',
  '-Wall',
  '-Wextra',
  '-o',
  outPath,
  src,
  ...(platform === 'linux' ? ['-ldl'] : []),
];
const res = spawnSync(compiler, exeFlags, { cwd: root, stdio: 'inherit' });
if (res.error) throw new Error(`Failed to run ${compiler}: ${res.error.message}`);
if (res.status !== 0) throw new Error(`Launcher build failed (exit ${res.status})`);
if (platform !== 'win32') chmodSync(outPath, 0o755);

copyFileSync(join(root, 'shell', 'lumi-shell.html'), join(outDir, 'lumi-shell.html'));
const sha256 = createHash('sha256').update(readFileSync(outPath)).digest('hex');

console.log(JSON.stringify({ ok: true, compiler, binary: exeName, platform, arch, sha256, libs }));
