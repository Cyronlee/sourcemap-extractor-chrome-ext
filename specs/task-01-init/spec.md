# Chrome Extension Spec (Task 01)

## Goal

Build a local developer-mode Chrome extension that can extract a website's source/resources from the current page's domain and package them into a zip, preserving directory structure.

## Scope

- User initiates extraction on the current tab (same domain).
- Extract as much as possible from resources discoverable via the page (scripts, styles, images, fonts, data files, etc.).
- Output is a zip file with the original URL path structure.
- Local dev mode only (no store release).

## Inputs & Outputs

- Input: current active tab URL.
- Output: downloadable zip containing fetched resources, preserving paths.

## Resource Types

Include:

- Source code: `.ts`, `.tsx`, `.js`, `.jsx`, `.css`, `.html`, `.json`, `.map`
- Static assets: `.png`, `.jpg`, `.jpeg`, `.gif`, `.webp`, `.svg`, `.ico`, `.woff`, `.woff2`, `.ttf`, `.eot`
- Other: `.txt`, `.xml`, `.wasm`
  Exclude:
- Cross-origin resources (unless same site origin as current page).
- Requests with blocked/failed fetch.

## Extraction Strategy

1. **Network-based discovery**
   - Capture resource URLs via `chrome.webRequest` or `chrome.devtools.network` for the active tab.
   - Track `responseHeaders` to determine content type and file extension.
2. **DOM-based discovery**
   - Parse the DOM of the active tab to find `src`, `href`, `srcset`, `data-*` URLs for assets.
3. **Source map expansion**
   - For JS/CSS with `sourceMappingURL`, fetch `.map` and extract original sources from the map.
   - Write original sources to matching paths from the map `sources` entries.
4. **Deduplication & Filtering**
   - Normalize URLs (strip query/hash for file naming).
   - Only include URLs that match the current origin.
5. **Fetch & Save**
   - Fetch resource content via background service worker with host permissions.
   - Save binary/text based on content type.

## Packaging

- Build a directory tree mirroring URL paths.
- Use zip library to package in-memory or stream-based.
- Provide a "Download ZIP" button in the popup.

## UX (Popup)

- Current tab URL display.
- Buttons: `Scan`, `Download ZIP`.
- Progress list: found count, fetched count, errors.
- Option toggles: include source maps, include binary assets.

## Permissions

- `activeTab`, `scripting`, `downloads`, `storage`, `webRequest`, `webRequestBlocking`
- Host permissions: `<all_urls>` (dev mode)

## Risks & Constraints

- Some assets may be blocked by CORS or require auth.
- Very large sites may produce large zips; warn user.
- Source map paths may be virtual; map to safe local paths.

## Milestones

1. Basic scan of network resources + zip download.
2. DOM scanning for assets.
3. Source map expansion.
4. UI polish + progress reporting.
