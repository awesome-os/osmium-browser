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

## License

Apache 2.0 (`Copyright 2027 AwesomeOs contributors`).
