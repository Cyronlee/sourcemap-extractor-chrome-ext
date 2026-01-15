import { zipSync } from "fflate";

const textDecoder = new TextDecoder();
const textEncoder = new TextEncoder();
const LOG_PREFIX = "[SourceExtractor]";

const state = {
  origin: null,
  urls: []
};

const TEXT_EXTENSIONS = new Set([
  ".js",
  ".jsx",
  ".ts",
  ".tsx",
  ".css",
  ".html",
  ".json",
  ".map",
  ".svg",
  ".txt",
  ".xml",
  ".wasm"
]);

const BINARY_EXTENSIONS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".ico",
  ".woff",
  ".woff2",
  ".ttf",
  ".eot",
  ".mp4",
  ".mp3",
  ".ogg",
  ".wav"
]);

function log(...args) {
  console.log(LOG_PREFIX, ...args);
}

function sendProgress(phase, done, total) {
  chrome.runtime.sendMessage({ type: "PROGRESS", phase, done, total });
}

function isSameOrigin(url, origin) {
  try {
    return new URL(url).origin === origin;
  } catch {
    return false;
  }
}

function getExtension(pathname) {
  const match = pathname.match(/\.[^./]+$/);
  return match ? match[0].toLowerCase() : "";
}

function extFromContentType(contentType) {
  if (!contentType) return "";
  const type = contentType.split(";")[0].trim();
  const map = {
    "text/html": ".html",
    "text/css": ".css",
    "text/plain": ".txt",
    "text/xml": ".xml",
    "application/json": ".json",
    "application/javascript": ".js",
    "text/javascript": ".js",
    "application/wasm": ".wasm",
    "image/svg+xml": ".svg"
  };
  return map[type] || "";
}

function shouldIncludeBinary(url, contentType, includeBinaries) {
  if (!includeBinaries) return false;
  const ext = getExtension(new URL(url).pathname);
  if (BINARY_EXTENSIONS.has(ext)) return true;
  if (!contentType) return false;
  return contentType.startsWith("image/") || contentType.startsWith("font/");
}

function isTextResource(url, contentType) {
  const ext = getExtension(new URL(url).pathname);
  if (TEXT_EXTENSIONS.has(ext)) return true;
  if (!contentType) return false;
  return (
    contentType.startsWith("text/") ||
    contentType.includes("javascript") ||
    contentType.includes("json") ||
    contentType.includes("xml")
  );
}

function normalizePath(pathname, contentType) {
  let path = pathname || "/";
  if (path.endsWith("/")) path += "index";
  if (path === "/") path = "/index";
  const ext = getExtension(path);
  if (!ext) {
    const inferred = extFromContentType(contentType);
    if (inferred) {
      path += inferred;
    }
  }
  return path;
}

function pathFromUrl(url, contentType) {
  const parsed = new URL(url);
  const normalized = normalizePath(parsed.pathname, contentType);
  return `${parsed.host}${normalized}`;
}

function sanitizePath(input) {
  return input
    .replace(/^[a-z]+:\/\//i, "")
    .replace(/^\/+/, "")
    .replace(/[?#].*$/, "")
    .replace(/[:*?"<>|]/g, "_")
    .replace(/\\/g, "/")
    .replace(/\.\./g, "_");
}

function findSourceMapUrl(text) {
  const match = text.match(/sourceMappingURL\s*=\s*([^\s*]+)/);
  if (!match) return null;
  return match[1].replace(/["']/g, "").replace(/\*\/$/, "").trim();
}

function resolveSourcePath(source, mapUrl, origin) {
  if (!source) return null;

  if (source.startsWith("webpack://")) {
    const cleaned = source.replace(/^webpack:\/\//, "");
    return `_sourcemap/${sanitizePath(cleaned)}`;
  }

  if (source.startsWith("http://") || source.startsWith("https://")) {
    const parsed = new URL(source);
    if (parsed.origin === origin) {
      return pathFromUrl(source, "");
    }
  }

  if (source.startsWith("/")) {
    const parsed = new URL(mapUrl);
    return `${parsed.host}${sanitizePath(source)}`;
  }

  try {
    const resolved = new URL(source, mapUrl).toString();
    if (isSameOrigin(resolved, origin)) {
      return pathFromUrl(resolved, "");
    }
  } catch {
    // fall through
  }

  return `_sourcemap/${sanitizePath(source)}`;
}

async function fetchResource(url) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed ${response.status} for ${url}`);
  }
  const contentType = response.headers.get("content-type") || "";
  const buffer = new Uint8Array(await response.arrayBuffer());
  return { buffer, contentType };
}

async function processSourceMap({
  mapText,
  mapUrl,
  origin,
  files
}) {
  let mapData;
  try {
    mapData = JSON.parse(mapText);
  } catch {
    return;
  }

  const sources = mapData.sources || [];
  const sourcesContent = mapData.sourcesContent || [];

  sources.forEach((source, index) => {
    const content = sourcesContent[index];
    if (content == null) return;
    const path = resolveSourcePath(source, mapUrl, origin);
    if (!path || files.has(path)) return;
    files.set(path, textEncoder.encode(content));
  });
}

function toBase64(bytes) {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

async function handleDownload({ includeSourcemaps, includeBinaries }) {
  if (!state.origin || state.urls.length === 0) {
    return { ok: false, error: "Nothing scanned yet." };
  }

  const files = new Map();
  let done = 0;
  const total = state.urls.length;

  for (const url of state.urls) {
    try {
      const { buffer, contentType } = await fetchResource(url);
      const filePath = pathFromUrl(url, contentType);

      if (!files.has(filePath)) {
        const ext = getExtension(new URL(url).pathname);
        const isBinary = shouldIncludeBinary(url, contentType, includeBinaries);
        const isText = isTextResource(url, contentType);

        if (isBinary || isText) {
          files.set(filePath, buffer);
        }

        if (includeSourcemaps && isText) {
          const text = textDecoder.decode(buffer);
          const mapHint = findSourceMapUrl(text);
          if (mapHint) {
            await addSourceMap(mapHint, url, files, state.origin);
          }
        }
      }
    } catch (error) {
      log("Fetch failed", url, error?.message || error);
    } finally {
      done += 1;
      sendProgress("Fetching", done, total);
    }
  }

  if (files.size === 0) {
    return { ok: false, error: "No downloadable files found." };
  }

  const zipData = zipSync(Object.fromEntries(files), { level: 6 });
  const base64 = toBase64(zipData);
  const dataUrl = `data:application/zip;base64,${base64}`;
  const filename = `${new URL(state.origin).host}-sources.zip`;

  await chrome.downloads.download({ url: dataUrl, filename, saveAs: true });

  return { ok: true, count: files.size };
}

async function addSourceMap(mapHint, parentUrl, files, origin) {
  let mapUrl = mapHint;
  let mapText = null;

  if (mapHint.startsWith("data:")) {
    const base64 = mapHint.split(",")[1] || "";
    const decoded = atob(base64);
    mapText = decoded;
    mapUrl = `${parentUrl}.map`;
  } else {
    try {
      mapUrl = new URL(mapHint, parentUrl).toString();
      const { buffer, contentType } = await fetchResource(mapUrl);
      if (!files.has(pathFromUrl(mapUrl, contentType))) {
        files.set(pathFromUrl(mapUrl, contentType), buffer);
      }
      mapText = textDecoder.decode(buffer);
    } catch {
      log("Sourcemap fetch failed", mapHint);
      return;
    }
  }

  if (mapText) {
    await processSourceMap({ mapText, mapUrl, origin, files });
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "SCAN_URLS") {
    const origin = new URL(message.pageUrl).origin;
    const urls = Array.isArray(message.urls) ? message.urls : [];
    const filtered = urls.filter((url) => isSameOrigin(url, origin));
    state.origin = origin;
    state.urls = Array.from(new Set(filtered));
    log("Scan complete", { origin: state.origin, count: state.urls.length });
    sendResponse({ ok: true, count: state.urls.length });
    return;
  }

  if (message?.type === "DOWNLOAD_ZIP") {
    log("Download start", {
      includeSourcemaps: message.includeSourcemaps,
      includeBinaries: message.includeBinaries
    });
    handleDownload(message)
      .then((result) => {
        log("Download finished", result);
        sendResponse(result);
      })
      .catch((error) => {
        log("Download error", error?.message || error);
        sendResponse({ ok: false, error: error?.message });
      });
    return true;
  }
});
