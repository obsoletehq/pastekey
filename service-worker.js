importScripts("detector.js");

const STORAGE_KEY = "entries";
const COPY_SOURCES_KEY = "copiedSources";
const MAX_COPY_SOURCES = 25;

async function getEntries() {
  const data = await chrome.storage.local.get(STORAGE_KEY);
  return Array.isArray(data[STORAGE_KEY]) ? data[STORAGE_KEY] : [];
}

async function getCopiedSources() {
  const data = await chrome.storage.session.get(COPY_SOURCES_KEY);
  return Array.isArray(data[COPY_SOURCES_KEY]) ? data[COPY_SOURCES_KEY] : [];
}

async function recordCopySource(source) {
  if (!source || typeof source.value !== "string" || !source.value.trim()) return;
  const sources = (await getCopiedSources()).filter((item) => item.value !== source.value);
  sources.unshift({
    value: source.value,
    hostname: String(source.hostname || "unknown"),
    url: String(source.url || ""),
    copiedAt: Number(source.copiedAt) || Date.now()
  });
  await chrome.storage.session.set({
    [COPY_SOURCES_KEY]: sources.slice(0, MAX_COPY_SOURCES)
  });
}

async function findCopySource(value) {
  const sources = await getCopiedSources();
  return sources.find((item) => item.value === value) || null;
}

async function clearBadge() {
  await chrome.action.setBadgeText({ text: "" });
}

async function saveEntry(rawEntry) {
  if (!rawEntry || typeof rawEntry.value !== "string" || !rawEntry.value.trim()) {
    return { saved: false, isDuplicate: false };
  }

  const entries = await getEntries();
  const value = rawEntry.value;
  const copiedFrom = await findCopySource(value);
  const hostname = copiedFrom?.hostname || String(rawEntry.hostname || "unknown");
  const url = copiedFrom ? copiedFrom.url : String(rawEntry.url || "");

  const existingIndex = entries.findIndex(
    (item) =>
      item.value === value &&
      (item.hostname === hostname ||
        (copiedFrom && String(item.hostname || "").startsWith("search (")))
  );

  let isDuplicate = false;
  if (existingIndex !== -1) {
    isDuplicate = true;
    entries[existingIndex] = {
      ...entries[existingIndex],
      hostname,
      url: url || entries[existingIndex].url,
      label: rawEntry.label || entries[existingIndex].label,
      createdAt: rawEntry.createdAt || Date.now()
    };
  } else {
    entries.unshift({
      id: crypto.randomUUID(),
      value,
      label: String(rawEntry.label || "API Key"),
      hostname,
      url,
      createdAt: Number(rawEntry.createdAt) || Date.now()
    });
  }

  await chrome.storage.local.set({ [STORAGE_KEY]: entries });
  await clearBadge();
  return { saved: true, isDuplicate, count: entries.length, hostname };
}

chrome.webNavigation.onBeforeNavigate.addListener(async (details) => {
  if (details.frameId !== 0 || !details.url) return;
  if (details.url.startsWith(chrome.runtime.getURL(""))) return;

  const match = globalThis.PasteKeyVaultDetector?.detectFromSearchUrl(details.url);
  if (!match) return;

  try {
    await saveEntry({
      value: match.value,
      label: match.label,
      hostname: match.hostname,
      url: "",
      createdAt: Date.now()
    });
    await chrome.tabs.update(details.tabId, { url: chrome.runtime.getURL("vault.html") });
  } catch (err) {
    console.error("Paste Key Vault: search intercept failed", err);
  }
});

chrome.action.onClicked.addListener(async () => {
  const url = chrome.runtime.getURL("vault.html");
  const existing = await chrome.tabs.query({ url: `${url}*` });
  if (existing.length > 0 && existing[0].id !== undefined) {
    await chrome.tabs.update(existing[0].id, { active: true });
    if (existing[0].windowId !== undefined) {
      await chrome.windows.update(existing[0].windowId, { focused: true });
    }
    return;
  }
  await chrome.tabs.create({ url });
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "RECORD_COPY") {
    (async () => {
      try {
        await recordCopySource(message.source);
        sendResponse({ ok: true });
      } catch (err) {
        sendResponse({ ok: false, error: err?.message || "Record failed" });
      }
    })();
    return true;
  }

  if (message?.type !== "SAVE_SECRET") return false;

  (async () => {
    try {
      const result = await saveEntry(message.entry);
      sendResponse(result);
    } catch (err) {
      console.error("Paste Key Vault: save failed", err);
      sendResponse({ saved: false, error: err?.message || "Save failed" });
    }
  })();

  return true;
});

chrome.runtime.onInstalled.addListener(async () => {
  await clearBadge();
});
