const scanButton = document.getElementById("scan-btn");
const downloadButton = document.getElementById("download-btn");
const statusEl = document.getElementById("status");
const progressEl = document.getElementById("progress");
const tabUrlEl = document.getElementById("tab-url");
const includeSourcemapsEl = document.getElementById("include-sourcemaps");
const includeBinariesEl = document.getElementById("include-binaries");

let activeTabId = null;

function setStatus(text) {
  statusEl.textContent = text;
}

function setProgress(text) {
  progressEl.textContent = text;
}

async function getActiveTab() {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  return tabs[0] || null;
}

async function ensureContentScript(tabId) {
  await chrome.scripting.executeScript({
    target: { tabId },
    files: ["contentScript.js"]
  });
}

async function collectResources(tab) {
  await ensureContentScript(tab.id);
  return await chrome.tabs.sendMessage(tab.id, { type: "COLLECT_RESOURCES" });
}

async function scan() {
  setStatus("Scanning...");
  setProgress("");
  downloadButton.disabled = true;

  const tab = await getActiveTab();
  if (!tab || !tab.id || !tab.url) {
    setStatus("No active tab.");
    return;
  }

  activeTabId = tab.id;
  tabUrlEl.textContent = tab.url;

  try {
    const { urls } = await collectResources(tab);
    console.log("[SourceExtractor]", "Collected URLs", urls?.length || 0);
    const response = await chrome.runtime.sendMessage({
      type: "SCAN_URLS",
      urls,
      pageUrl: tab.url
    });
    console.log("[SourceExtractor]", "Scan response", response);
    setStatus(`Scan complete: ${response?.count || 0} urls`);
    downloadButton.disabled = false;
  } catch (error) {
    console.log("[SourceExtractor]", "Scan failed", error);
    setStatus("Scan failed.");
    setProgress(error?.message || "Unknown error.");
  }
}

async function downloadZip() {
  if (!activeTabId) {
    setStatus("Scan first.");
    return;
  }

  setStatus("Preparing zip...");
  setProgress("");
  downloadButton.disabled = true;

  try {
    const response = await chrome.runtime.sendMessage({
      type: "DOWNLOAD_ZIP",
      includeSourcemaps: includeSourcemapsEl.checked,
      includeBinaries: includeBinariesEl.checked
    });
    console.log("[SourceExtractor]", "Download response", response);
    if (response?.ok) {
      setStatus("Download started.");
    } else {
      setStatus("Download failed.");
      setProgress(response?.error || "Unknown error.");
    }
  } catch (error) {
    console.log("[SourceExtractor]", "Download failed", error);
    setStatus("Download failed.");
    setProgress(error?.message || "Unknown error.");
  } finally {
    downloadButton.disabled = false;
  }
}

scanButton.addEventListener("click", scan);
downloadButton.addEventListener("click", downloadZip);

chrome.runtime.onMessage.addListener((message) => {
  if (message?.type === "PROGRESS") {
    const { done, total, phase } = message;
    setProgress(`${phase}: ${done}/${total}`);
  }
});

getActiveTab().then((tab) => {
  tabUrlEl.textContent = tab?.url || "No active tab";
});
