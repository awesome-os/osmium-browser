# Osmium Browser (Sectium Lumi Shell)

Standalone, zero-dependency downloads for **Windows (`x64`)**, **Linux (`x64` / `arm64`)**, and **macOS (`arm64`)** — bundling the **Lumi TypeScript Shell** (from [`awesome-os/cap-sectium-browser`](https://github.com/awesome-os/cap-sectium-browser)) with a pure C11 native launcher compiled with Clang.

## Downloads

Grab the archive for your platform from **[GitHub Releases](https://github.com/awesome-os/osmium-browser/releases)**:

| Platform | Archive | SHA-256 |
|---|---|---|
| Windows (`x64`) | `osmium-browser-win32-x64.zip` | Verified via `SHA256SUMS.txt` |
| Linux (`x64`) | `osmium-browser-linux-x64.tar.gz` | Verified via `SHA256SUMS.txt` |
| macOS (`arm64`) | `osmium-browser-darwin-arm64.tar.gz` | Verified via `SHA256SUMS.txt` |

Or open the live web version immediately: **https://awesome-os.github.io/cap-sectium-browser/**

## Usage

Unzip/extract and run:
```bash
# Linux / macOS
./osmium-browser

# Windows
.\osmium-browser.exe
```

Useful flags:
```bash
./osmium-browser --version
./osmium-browser --print-shell-path
./osmium-browser --url https://awesome-os.github.io/cap-desktop/
```

## Build From Source

Requires only **Node.js 22+** and **Clang** (zero npm dependencies, zero Zig):
```bash
npm test
npm run build
npm run package
```

## Pairing With `awesome-os/cap-electron` & `sectium.exe`

`osmium-browser` bundles the native C11 launcher and Lumi Shell (`shell/lumi-shell.html`). When paired with [`awesome-os/cap-electron`](https://github.com/awesome-os/cap-electron) and a compiled `sectium.exe` Chromium runtime, the runtime binary is resolved in this order:

1. `SECTIUM_BIN` environment variable
2. `E:\b8g-chromium-real\src\out\B8gRelease\sectium.exe`
3. `<repo>/runtime/sectium.exe`

Use [`scripts/package-sectium-runtime.mts`](scripts/package-sectium-runtime.mts) to inspect or stage the minimal standalone runtime:

```bash
# Inspect exact file list, sizes, and SHA-256 plan (no copy/upload)
node scripts/package-sectium-runtime.mts --dry-run

# Optional: compute SHA-256 digests during dry-run
node scripts/package-sectium-runtime.mts --dry-run --hash

# Stage minimal runtime + SHA256SUMS.txt + sectium-runtime-manifest.json
node scripts/package-sectium-runtime.mts --out <dir>
```

### Measured Minimal Runtime Manifest (`B8gRelease`)

From `E:\b8g-chromium-real\src\out\B8gRelease\` (`is_debug = false`, `is_component_build = true`, `symbol_level = 0`, `use_lld = true`):

| Category | Included | Files | Size (MB) |
|---|---|---:|---:|
| `dll` | Top-level `*.dll` | 574 | 1,303.35 |
| `pak` | Top-level `*.pak` (`resources.pak`, `chrome_100_percent.pak`, `chrome_200_percent.pak`, `headless_command_resources.pak`) | 4 | 22.55 |
| `icu` | `icudtl.dat` | 1 | 10.19 |
| `v8-snapshot` | `v8_context_snapshot.bin`, `snapshot_blob.bin` | 2 | 5.57 |
| `executable` | `sectium.exe` (2.53 MB), `sectium-node.exe` (0.01 MB) | 2 | 2.54 |
| `locale` | `locales/en-US.pak` | 1 | 0.56 |
| `angledata` | `angledata/*` | 2 | 0.13 |
| `resources` | `resources/*` | 5 | 0.08 |
| `mei-preload` | `MEIPreload/*` | 2 | 0.01 |
| `iwa-key-dist` | `IwaKeyDistribution/*` | 2 | <0.01 |
| `manifest` | `160.0.8172.0.manifest`, `160.0.8177.0.manifest` | 2 | <0.01 |
| `vulkan-icd` | `vk_swiftshader_icd.json` | 1 | <0.01 |
| **Total (uncompressed)** | | **598** | **1,344.99** |

> **Note:** Because `B8gRelease` is currently a component build (`is_component_build = true`), top-level `*.dll` files account for 1,303.35 MB of the 1,344.99 MB total (`1,410,320,866` bytes). Binaries are **not** committed to git or uploaded automatically. A non-component build (`is_component_build = false`) will substantially reduce the file count and runtime footprint.

## License

Apache 2.0 (`Copyright 2027 AwesomeOs contributors`).
