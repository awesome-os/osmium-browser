#!/usr/bin/env node
/**
 * @file scripts/package-sectium-runtime.mts
 * @description Resolves the compiled `sectium.exe` Chromium runtime and either
 * prints a dry-run manifest plan (`--dry-run`) or copies the minimal standalone
 * runtime files into a target directory (`--out <dir>`) with SHA-256 checksums.
 *
 * Resolution order for `sectium.exe`:
 *   1. `SECTIUM_BIN` environment variable
 *   2. `E:\b8g-chromium-real\src\out\B8gRelease\sectium.exe`
 *   3. `<repo>/runtime/sectium.exe`
 *
 * Usage:
 *   node scripts/package-sectium-runtime.mts --dry-run
 *   node scripts/package-sectium-runtime.mts --dry-run --hash
 *   node scripts/package-sectium-runtime.mts --out <dir>
 */
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  createReadStream,
  existsSync,
  mkdirSync,
  readdirSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

interface RuntimeEntry {
  relPath: string;
  absPath: string;
  bytes: number;
  category: string;
  sha256?: string;
}

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const computeHash = args.includes('--hash');
const outIdx = args.indexOf('--out');
const outDir = outIdx >= 0 ? args[outIdx + 1] : undefined;

if (!dryRun && !outDir) {
  console.error('Usage: node scripts/package-sectium-runtime.mts --dry-run [--hash] | --out <dir>');
  process.exit(1);
}
if (outIdx >= 0 && !outDir) {
  console.error('Missing directory path after --out');
  process.exit(1);
}

function resolveSectiumBin(): string {
  const candidates = [
    process.env.SECTIUM_BIN,
    'E:\\b8g-chromium-real\\src\\out\\B8gRelease\\sectium.exe',
    join(root, 'runtime', 'sectium.exe'),
  ].filter((c): c is string => Boolean(c));

  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  throw new Error(
    `Could not locate sectium.exe. Checked:\n${candidates.map((c) => `  - ${c}`).join('\n')}`
  );
}

function toPosix(p: string): string {
  return p.split(sep).join('/');
}

function collectDirRecursive(baseDir: string, subDir: string, category: string, out: RuntimeEntry[]) {
  const fullDir = join(baseDir, subDir);
  if (!existsSync(fullDir)) return;
  for (const entry of readdirSync(fullDir, { withFileTypes: true })) {
    const absPath = join(fullDir, entry.name);
    if (entry.isDirectory()) {
      collectDirRecursive(baseDir, join(subDir, entry.name), category, out);
    } else if (entry.isFile()) {
      out.push({
        relPath: toPosix(relative(baseDir, absPath)),
        absPath,
        bytes: statSync(absPath).size,
        category,
      });
    }
  }
}

function collectMinimalRuntime(runtimeDir: string): RuntimeEntry[] {
  const entries: RuntimeEntry[] = [];
  const seen = new Set<string>();

  const addFile = (rel: string, category: string) => {
    const absPath = join(runtimeDir, rel);
    const norm = toPosix(rel);
    if (seen.has(norm) || !existsSync(absPath)) return;
    const st = statSync(absPath);
    if (!st.isFile()) return;
    seen.add(norm);
    entries.push({ relPath: norm, absPath, bytes: st.size, category });
  };

  // Core executables & required data blobs
  addFile('sectium.exe', 'executable');
  addFile('sectium-node.exe', 'executable');
  addFile('icudtl.dat', 'icu');
  addFile('v8_context_snapshot.bin', 'v8-snapshot');
  addFile('snapshot_blob.bin', 'v8-snapshot');
  addFile('vk_swiftshader_icd.json', 'vulkan-icd');

  // Top-level runtime DLLs, PAKs, and version manifests
  for (const dirent of readdirSync(runtimeDir, { withFileTypes: true })) {
    if (!dirent.isFile()) continue;
    const name = dirent.name;
    const lower = name.toLowerCase();
    if (lower.endsWith('.dll')) {
      addFile(name, 'dll');
    } else if (lower.endsWith('.pak')) {
      addFile(name, 'pak');
    } else if (lower.endsWith('.manifest')) {
      addFile(name, 'manifest');
    }
  }

  // Minimal locale + supporting runtime folders
  addFile(join('locales', 'en-US.pak'), 'locale');
  collectDirRecursive(runtimeDir, 'angledata', 'angledata', entries);
  collectDirRecursive(runtimeDir, 'MEIPreload', 'mei-preload', entries);
  collectDirRecursive(runtimeDir, 'IwaKeyDistribution', 'iwa-key-dist', entries);
  collectDirRecursive(runtimeDir, 'resources', 'resources', entries);

  entries.sort((a, b) => a.relPath.localeCompare(b.relPath));
  return entries;
}

async function sha256File(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    const stream = createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

function mb(bytes: number): number {
  return Math.round((bytes / (1024 * 1024)) * 100) / 100;
}

const sectiumBin = resolveSectiumBin();
const runtimeDir = dirname(sectiumBin);
const entries = collectMinimalRuntime(runtimeDir);
const totalBytes = entries.reduce((sum, e) => sum + e.bytes, 0);

const byCategory: Record<string, { files: number; bytes: number; mb: number }> = {};
for (const e of entries) {
  const bucket = (byCategory[e.category] ??= { files: 0, bytes: 0, mb: 0 });
  bucket.files += 1;
  bucket.bytes += e.bytes;
  bucket.mb = mb(bucket.bytes);
}

if (dryRun) {
  if (computeHash) {
    for (const e of entries) {
      e.sha256 = await sha256File(e.absPath);
    }
  }

  console.log(
    JSON.stringify(
      {
        mode: 'dry-run',
        sectiumBin,
        runtimeDir,
        totalFiles: entries.length,
        totalBytes,
        totalMB: mb(totalBytes),
        sha256Plan: computeHash
          ? 'computed'
          : 'deferred (pass --hash or run with --out <dir> to emit SHA256SUMS.txt)',
        byCategory,
        files: entries.map((e) => ({
          path: e.relPath,
          bytes: e.bytes,
          mb: mb(e.bytes),
          category: e.category,
          ...(e.sha256 ? { sha256: e.sha256 } : {}),
        })),
      },
      null,
      2
    )
  );
  process.exit(0);
}

const targetDir = outDir!;
mkdirSync(targetDir, { recursive: true });

const checksumLines: string[] = [];
const manifestFiles: Array<{ path: string; bytes: number; mb: number; category: string; sha256: string }> = [];

for (const e of entries) {
  const destPath = join(targetDir, e.relPath);
  mkdirSync(dirname(destPath), { recursive: true });
  copyFileSync(e.absPath, destPath);
  const digest = await sha256File(destPath);
  e.sha256 = digest;
  checksumLines.push(`${digest}  ${e.relPath}`);
  manifestFiles.push({
    path: e.relPath,
    bytes: e.bytes,
    mb: mb(e.bytes),
    category: e.category,
    sha256: digest,
  });
}

writeFileSync(join(targetDir, 'SHA256SUMS.txt'), checksumLines.join('\n') + '\n', 'utf8');
writeFileSync(
  join(targetDir, 'sectium-runtime-manifest.json'),
  JSON.stringify(
    {
      sectiumBin,
      runtimeDir,
      totalFiles: entries.length,
      totalBytes,
      totalMB: mb(totalBytes),
      byCategory,
      files: manifestFiles,
    },
    null,
    2
  ) + '\n',
  'utf8'
);

console.log(
  JSON.stringify({
    ok: true,
    mode: 'copy',
    outDir: targetDir,
    totalFiles: entries.length,
    totalBytes,
    totalMB: mb(totalBytes),
    byCategory,
  })
);
