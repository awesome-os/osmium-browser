#!/usr/bin/env node
/**
 * @file scripts/package-release.mts
 * @description Packages the compiled native launcher + bundled `lumi-shell.html`
 * + `manifest.json` + `prebuilt/manifest` + `cas/oci-image-manifest.json`
 * + `assets/*` + LICENSE + README into `dist/releases/` archives with `SHA256SUMS.txt`.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const binDir = join(root, 'dist', 'bin');
const relDir = join(root, 'dist', 'releases');
const stageDir = join(root, 'dist', 'stage');
rmSync(stageDir, { recursive: true, force: true });
mkdirSync(relDir, { recursive: true });
mkdirSync(stageDir, { recursive: true });

const platform = process.platform;
const arch = process.arch === 'arm64' ? 'arm64' : 'x64';
const exeName = platform === 'win32'
  ? `osmium-browser-${platform}-${arch}.exe`
  : `osmium-browser-${platform}-${arch}`;

if (!existsSync(join(binDir, exeName))) {
  throw new Error(`Missing built binary: ${join(binDir, exeName)}. Run npm run build first.`);
}

copyFileSync(join(binDir, exeName), join(stageDir, platform === 'win32' ? 'osmium-browser.exe' : 'osmium-browser'));
const libExt = platform === 'win32' ? '.dll' : platform === 'darwin' ? '.dylib' : '.so';
for (const libName of [
  'libawesome_chromium_content_abi',
  'libawesome_skia_abi',
  'libawesome_dawn_abi',
]) {
  const f = `${libName}${libExt}`;
  if (existsSync(join(binDir, f))) {
    copyFileSync(join(binDir, f), join(stageDir, f));
  }
}
copyFileSync(join(root, 'shell', 'lumi-shell.html'), join(stageDir, 'lumi-shell.html'));
copyFileSync(join(root, 'LICENSE'), join(stageDir, 'LICENSE'));
copyFileSync(join(root, 'README.md'), join(stageDir, 'README.md'));

const bundleDir = join(root, 'bundle');
if (existsSync(bundleDir)) {
  cpSync(bundleDir, stageDir, { recursive: true });
}

const archiveName = platform === 'win32'
  ? `osmium-browser-${platform}-${arch}.zip`
  : `osmium-browser-${platform}-${arch}.tar.gz`;
const archivePath = join(relDir, archiveName);

if (platform === 'win32') {
  const z = spawnSync('pwsh', [
    '-NoProfile',
    '-Command',
    `Compress-Archive -Path '${stageDir}\\*' -DestinationPath '${archivePath}' -Force`,
  ], { stdio: 'inherit' });
  if (z.status !== 0) throw new Error('Compress-Archive failed');
} else {
  const t = spawnSync('tar', ['-czf', archivePath, '-C', stageDir, '.'], { stdio: 'inherit' });
  if (t.status !== 0) throw new Error('tar packaging failed');
}

const files = readdirSync(relDir).filter((f) => f !== 'SHA256SUMS.txt').sort();
const sums = files.map((f) => {
  const hash = createHash('sha256').update(readFileSync(join(relDir, f))).digest('hex');
  return `${hash}  ${f}`;
});
writeFileSync(join(relDir, 'SHA256SUMS.txt'), sums.join('\n') + '\n', 'utf8');

console.log(JSON.stringify({ ok: true, archive: archiveName, files: sums.length }));
