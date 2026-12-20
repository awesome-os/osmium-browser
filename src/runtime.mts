#!/usr/bin/env node
/**
 * @file src/runtime.mts
 * @description Zero-dependency runtime manifest loader, SHA-256 archive verifier,
 * and `awesome-os/cap-electron` Lumi shell launch bridge for `osmium-browser`.
 *
 * Launches `shell/lumi-shell.html` directly on the pinned `v0.4.0-runtime`
 * Sectium executable (`sectium.exe` on win32-x64, `chrome` on linux-x64)
 * instead of delegating to the user's default system browser.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export type SupportedPlatformKey = 'win32-x64' | 'linux-x64';

export interface RuntimeAsset {
  asset: string;
  sizeBytes: number;
  sizeMB: number;
  sha256: string;
  url: string;
  executable: string;
}

export interface CapElectronPin {
  repo: string;
  url: string;
  package: string;
  id: string;
  version: string;
  commit: string;
  entryPoints: {
    main: string;
    capability: string;
    cli: string;
    hook: string;
  };
  triplet: {
    abi: string;
    signature: string;
    impl: string;
  };
}

export interface RuntimeManifest {
  schemaVersion: number;
  releaseTag: string;
  releaseUrl: string;
  lumiShell: string;
  capElectron: CapElectronPin;
  runtimes: Record<SupportedPlatformKey, RuntimeAsset>;
}

export interface ChecksumResult {
  ok: boolean;
  filePath: string;
  expected: string;
  actual: string;
}

export interface CapElectronBridgeInfo {
  pin: CapElectronPin;
  localRoot: string | null;
  entryPath: string | null;
  availableLocally: boolean;
}

export interface ResolvedExecutable {
  platformKey: SupportedPlatformKey;
  asset: RuntimeAsset;
  executablePath: string;
  source: 'env' | 'runtime-dir' | 'local-build';
}

export interface LumiLaunchSpec {
  platformKey: SupportedPlatformKey;
  executable: string;
  executableSource: ResolvedExecutable['source'];
  shellPath: string;
  shellUrl: string;
  args: string[];
  env: Record<string, string>;
  capElectron: CapElectronBridgeInfo;
  releaseTag: string;
}

export class RuntimeNotInstalledError extends Error {
  readonly platformKey: SupportedPlatformKey;
  readonly asset: RuntimeAsset;
  readonly checkedPaths: string[];

  constructor(platformKey: SupportedPlatformKey, asset: RuntimeAsset, checkedPaths: string[]) {
    super(
      [
        `Sectium runtime for ${platformKey} is not installed.`,
        `Checked:`,
        ...checkedPaths.map((p) => `  - ${p}`),
        `Download ${asset.asset} (${asset.sizeMB} MB, sha256:${asset.sha256}) from:`,
        `  ${asset.url}`,
        `Verify its checksum before extracting, or set SECTIUM_BIN to your compiled ${asset.executable}.`,
      ].join('\n')
    );
    this.name = 'RuntimeNotInstalledError';
    this.platformKey = platformKey;
    this.asset = asset;
    this.checkedPaths = checkedPaths;
  }
}

export class ChecksumMismatchError extends Error {
  readonly filePath: string;
  readonly expected: string;
  readonly actual: string;

  constructor(filePath: string, expected: string, actual: string) {
    super(
      `SHA-256 checksum mismatch for ${filePath}:\n  expected: ${expected}\n  actual:   ${actual}`
    );
    this.name = 'ChecksumMismatchError';
    this.filePath = filePath;
    this.expected = expected;
    this.actual = actual;
  }
}

export const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const DEFAULT_MANIFEST_PATH = join(REPO_ROOT, 'runtime-manifest.json');
const DEFAULT_WIN32_LOCAL_BUILD = 'E:\\b8g-chromium-real\\src\\out\\B8gRelease\\sectium.exe';

function normalizeSha256(digest: string): string {
  return digest.trim().toLowerCase().replace(/^sha256:/, '');
}

export function loadRuntimeManifest(manifestPath = DEFAULT_MANIFEST_PATH): RuntimeManifest {
  const raw = readFileSync(manifestPath, 'utf8');
  const parsed = JSON.parse(raw) as RuntimeManifest;
  if (parsed.schemaVersion !== 1 || !parsed.releaseTag || !parsed.capElectron?.commit) {
    throw new Error(`Invalid runtime manifest at ${manifestPath}`);
  }
  return parsed;
}

export function getPlatformKey(
  platform: NodeJS.Platform = process.platform,
  arch: string = process.arch
): SupportedPlatformKey {
  const key = `${platform}-${arch}`;
  if (key === 'win32-x64' || key === 'linux-x64') {
    return key;
  }
  throw new Error(
    `Unsupported Sectium runtime platform "${key}". Published v0.4.0-runtime binaries cover win32-x64 and linux-x64.`
  );
}

export function getRuntimeAsset(
  platformKey: SupportedPlatformKey,
  manifest: RuntimeManifest = loadRuntimeManifest()
): RuntimeAsset {
  const asset = manifest.runtimes[platformKey];
  if (!asset) {
    throw new Error(`No runtime asset pinned for platform "${platformKey}" in ${manifest.releaseTag}`);
  }
  return asset;
}

export async function computeFileSha256(filePath: string): Promise<string> {
  return new Promise((resolveHash, reject) => {
    const hash = createHash('sha256');
    const stream = createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolveHash(hash.digest('hex')));
    stream.on('error', reject);
  });
}

export async function verifyArchiveChecksum(
  filePath: string,
  expectedSha256: string
): Promise<ChecksumResult> {
  if (!existsSync(filePath)) {
    throw new Error(`Archive not found for checksum verification: ${filePath}`);
  }
  const expected = normalizeSha256(expectedSha256);
  const actual = await computeFileSha256(filePath);
  return {
    ok: actual === expected,
    filePath,
    expected,
    actual,
  };
}

export async function assertArchiveChecksum(
  filePath: string,
  expectedSha256: string
): Promise<ChecksumResult> {
  const result = await verifyArchiveChecksum(filePath, expectedSha256);
  if (!result.ok) {
    throw new ChecksumMismatchError(result.filePath, result.expected, result.actual);
  }
  return result;
}

export interface ResolveExecutableOptions {
  manifest?: RuntimeManifest;
  platformKey?: SupportedPlatformKey;
  runtimeDir?: string;
  env?: NodeJS.ProcessEnv;
}

export function resolveSectiumExecutable(
  opts: ResolveExecutableOptions = {}
): ResolvedExecutable | null {
  const manifest = opts.manifest ?? loadRuntimeManifest();
  const env = opts.env ?? process.env;
  const platformKey = opts.platformKey ?? getPlatformKey();
  const asset = getRuntimeAsset(platformKey, manifest);
  const runtimeDir = opts.runtimeDir ?? join(REPO_ROOT, 'runtime');

  const candidates: Array<{ path: string; source: ResolvedExecutable['source'] }> = [];
  if (env.SECTIUM_BIN) {
    candidates.push({ path: resolve(env.SECTIUM_BIN), source: 'env' });
  }
  candidates.push({ path: join(runtimeDir, platformKey, asset.executable), source: 'runtime-dir' });
  candidates.push({ path: join(runtimeDir, asset.executable), source: 'runtime-dir' });
  if (platformKey === 'win32-x64') {
    candidates.push({ path: DEFAULT_WIN32_LOCAL_BUILD, source: 'local-build' });
  }

  for (const candidate of candidates) {
    if (existsSync(candidate.path)) {
      return {
        platformKey,
        asset,
        executablePath: candidate.path,
        source: candidate.source,
      };
    }
  }
  return null;
}

export function requireSectiumExecutable(opts: ResolveExecutableOptions = {}): ResolvedExecutable {
  const manifest = opts.manifest ?? loadRuntimeManifest();
  const env = opts.env ?? process.env;
  const platformKey = opts.platformKey ?? getPlatformKey();
  const asset = getRuntimeAsset(platformKey, manifest);
  const runtimeDir = opts.runtimeDir ?? join(REPO_ROOT, 'runtime');

  const resolved = resolveSectiumExecutable({ manifest, platformKey, runtimeDir, env });
  if (resolved) return resolved;

  const checked: string[] = [];
  if (env.SECTIUM_BIN) checked.push(resolve(env.SECTIUM_BIN));
  checked.push(join(runtimeDir, platformKey, asset.executable));
  checked.push(join(runtimeDir, asset.executable));
  if (platformKey === 'win32-x64') checked.push(DEFAULT_WIN32_LOCAL_BUILD);

  throw new RuntimeNotInstalledError(platformKey, asset, checked);
}

export function resolveCapElectronBridge(opts?: {
  manifest?: RuntimeManifest;
  env?: NodeJS.ProcessEnv;
  repoRoot?: string;
}): CapElectronBridgeInfo {
  const manifest = opts?.manifest ?? loadRuntimeManifest();
  const env = opts?.env ?? process.env;
  const repoRoot = opts?.repoRoot ?? REPO_ROOT;
  const pin = manifest.capElectron;

  const candidates = [
    env.CAP_ELECTRON_DIR ? resolve(env.CAP_ELECTRON_DIR) : null,
    join(repoRoot, '.caps', 'cap-electron'),
    join(repoRoot, '..', 'cap-electron'),
  ].filter((p): p is string => Boolean(p));

  for (const root of candidates) {
    const entry = join(root, pin.entryPoints.main);
    if (existsSync(entry)) {
      return {
        pin,
        localRoot: root,
        entryPath: entry,
        availableLocally: true,
      };
    }
  }

  return {
    pin,
    localRoot: null,
    entryPath: null,
    availableLocally: false,
  };
}

export interface LaunchLumiOptions extends ResolveExecutableOptions {
  repoRoot?: string;
  shellPath?: string;
  archivePath?: string;
  extraArgs?: string[];
  headless?: boolean;
  dryRun?: boolean;
}

export async function buildLumiLaunchSpec(opts: LaunchLumiOptions = {}): Promise<LumiLaunchSpec> {
  const manifest = opts.manifest ?? loadRuntimeManifest();
  const repoRoot = opts.repoRoot ?? REPO_ROOT;
  const shellPath = resolve(opts.shellPath ?? join(repoRoot, manifest.lumiShell));
  if (!existsSync(shellPath)) {
    throw new Error(`Bundled Lumi shell not found: ${shellPath}`);
  }

  const platformKey = opts.platformKey ?? getPlatformKey();
  const asset = getRuntimeAsset(platformKey, manifest);

  if (opts.archivePath) {
    await assertArchiveChecksum(opts.archivePath, asset.sha256);
  }

  const executable = requireSectiumExecutable({
    manifest,
    platformKey,
    runtimeDir: opts.runtimeDir,
    env: opts.env,
  });

  const capElectron = resolveCapElectronBridge({ manifest, env: opts.env, repoRoot });
  const shellUrl = pathToFileURL(shellPath).href;

  const args = [
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-networking',
    ...(opts.headless ? ['--headless=new'] : []),
    ...(opts.extraArgs ?? []),
    shellUrl,
  ];

  const env: Record<string, string> = {
    SECTIUM_BIN: executable.executablePath,
    OSMIUM_RELEASE_TAG: manifest.releaseTag,
    OSMIUM_CAP_ELECTRON_COMMIT: capElectron.pin.commit,
    OSMIUM_LUMI_SHELL: shellPath,
  };
  if (capElectron.localRoot) {
    env.CAP_ELECTRON_DIR = capElectron.localRoot;
  }

  return {
    platformKey,
    executable: executable.executablePath,
    executableSource: executable.source,
    shellPath,
    shellUrl,
    args,
    env,
    capElectron,
    releaseTag: manifest.releaseTag,
  };
}

export async function launchLumiShell(
  opts: LaunchLumiOptions = {}
): Promise<{ spec: LumiLaunchSpec; child?: ChildProcess }> {
  const spec = await buildLumiLaunchSpec(opts);
  if (opts.dryRun) {
    return { spec };
  }
  const child = spawn(spec.executable, spec.args, {
    stdio: 'inherit',
    env: { ...process.env, ...spec.env },
  });
  return { spec, child };
}

async function runCli(): Promise<void> {
  const args = process.argv.slice(2);
  const manifest = loadRuntimeManifest();

  if (args.includes('--print-manifest')) {
    console.log(JSON.stringify(manifest, null, 2));
    return;
  }

  const verifyIdx = args.indexOf('--verify');
  if (verifyIdx >= 0) {
    const archivePath = args[verifyIdx + 1];
    const platformArg = args[verifyIdx + 2] as SupportedPlatformKey | undefined;
    if (!archivePath) {
      throw new Error('Usage: node src/runtime.mts --verify <archive-path> [win32-x64|linux-x64]');
    }
    const platformKey = platformArg ?? getPlatformKey();
    const asset = getRuntimeAsset(platformKey, manifest);
    const result = await assertArchiveChecksum(archivePath, asset.sha256);
    console.log(JSON.stringify({ ok: true, platformKey, asset: asset.asset, ...result }));
    return;
  }

  if (args.includes('--check')) {
    const platformKey = getPlatformKey();
    const resolved = resolveSectiumExecutable({ manifest, platformKey });
    const capElectron = resolveCapElectronBridge({ manifest });
    console.log(
      JSON.stringify(
        {
          releaseTag: manifest.releaseTag,
          platformKey,
          runtimeInstalled: Boolean(resolved),
          executable: resolved?.executablePath ?? null,
          source: resolved?.source ?? null,
          expectedAsset: manifest.runtimes[platformKey],
          capElectron,
        },
        null,
        2
      )
    );
    return;
  }

  const dryRun = args.includes('--dry-run');
  const { spec } = await launchLumiShell({ dryRun });
  if (dryRun) {
    console.log(JSON.stringify(spec, null, 2));
  }
}

const isMain =
  typeof process.argv[1] === 'string' &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isMain) {
  runCli().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
