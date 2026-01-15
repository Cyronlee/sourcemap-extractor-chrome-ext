# sourcemap-extractor-chrome-ext

Chrome extension (dev mode) to scan the current site, extract source/assets
(including sourcemaps), and download a zip with original paths.

![screenshot](./screenshot.png)

## Requirements

- Bun
- Chrome (developer mode enabled)

## Install

```bash
bun install
```

## Build

```bash
bun run build
```

## Load the extension

1. Open `chrome://extensions`
2. Enable Developer mode
3. Click "Load unpacked" and select the `dist/` folder

## Usage

1. Open a target webpage
2. Click the extension icon
3. Click "Scan"
4. Click "Download ZIP"

## Notes

- Only same-origin resources are collected.
- Some resources may be blocked by auth or CORS.
