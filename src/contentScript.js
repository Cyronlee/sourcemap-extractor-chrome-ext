const URL_ATTRS = ["src", "href", "poster", "data-src", "data-href"];

function toAbsoluteUrl(value) {
  if (!value) return null;
  try {
    return new URL(value, window.location.href).toString();
  } catch {
    return null;
  }
}

function collectFromElements() {
  const urls = new Set();
  const elements = document.querySelectorAll(
    [
      "script[src]",
      "link[href]",
      "img[src]",
      "img[srcset]",
      "source[src]",
      "source[srcset]",
      "video[src]",
      "audio[src]",
      "image[href]",
      "use[href]"
    ].join(",")
  );

  elements.forEach((el) => {
    URL_ATTRS.forEach((attr) => {
      const value = el.getAttribute(attr);
      const absolute = toAbsoluteUrl(value);
      if (absolute) urls.add(absolute);
    });

    const srcset = el.getAttribute("srcset");
    if (srcset) {
      srcset.split(",").forEach((entry) => {
        const [candidate] = entry.trim().split(/\s+/);
        const absolute = toAbsoluteUrl(candidate);
        if (absolute) urls.add(absolute);
      });
    }
  });

  document.querySelectorAll("[style]").forEach((el) => {
    const style = el.getAttribute("style");
    if (!style) return;
    extractCssUrls(style).forEach((url) => urls.add(url));
  });

  document.querySelectorAll("style").forEach((styleEl) => {
    const text = styleEl.textContent || "";
    extractCssUrls(text).forEach((url) => urls.add(url));
  });

  return urls;
}

function extractCssUrls(text) {
  const urls = [];
  const regex = /url\((['"]?)(.*?)\1\)/g;
  let match;
  while ((match = regex.exec(text))) {
    const value = match[2];
    const absolute = toAbsoluteUrl(value);
    if (absolute) urls.push(absolute);
  }
  return urls;
}

function collectFromPerformance() {
  const urls = new Set();
  const entries = performance.getEntriesByType("resource");
  entries.forEach((entry) => {
    if (entry && entry.name) {
      urls.add(entry.name);
    }
  });
  return urls;
}

function collectResources() {
  const urls = new Set();
  collectFromElements().forEach((url) => urls.add(url));
  collectFromPerformance().forEach((url) => urls.add(url));
  return Array.from(urls);
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "COLLECT_RESOURCES") {
    const urls = collectResources();
    sendResponse({ urls });
  }
});
