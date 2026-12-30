importScripts("detector.js");

const STORAGE_KEY = "entries";
const COPY_SOURCES_KEY = "copiedSources";
const LOGIN_HINTS_KEY = "loginHints";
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

async function recordLoginHint(hostname, login) {
  if (!hostname || !login) return;
  const data = await chrome.storage.session.get(LOGIN_HINTS_KEY);
  const hints = data[LOGIN_HINTS_KEY] && typeof data[LOGIN_HINTS_KEY] === "object"
    ? data[LOGIN_HINTS_KEY]
    : {};
  hints[hostname] = String(login).trim();
  await chrome.storage.session.set({ [LOGIN_HINTS_KEY]: hints });
}

async function getLoginHint(hostname) {
  if (!hostname) return "";
  const data = await chrome.storage.session.get(LOGIN_HINTS_KEY);
  return data[LOGIN_HINTS_KEY]?.[hostname] || "";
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
  const kind = rawEntry.kind === "password" ? "password" : "api_key";

  let hostname = String(rawEntry.hostname || "unknown");
  let url = String(rawEntry.url || "");
  let login = "";
  let copiedFrom = null;

  if (kind === "password") {
    login = String(rawEntry.login || "").trim() || (await getLoginHint(hostname));
  } else {
    copiedFrom = await findCopySource(value);
    if (copiedFrom) {
      hostname = copiedFrom.hostname;
      url = copiedFrom.url;
    }
  }

  const existingIndex = entries.findIndex((item) => {
    const itemKind = item.kind === "password" ? "password" : "api_key";
    if (itemKind !== kind) return false;
    if (kind === "password") {
      if (item.hostname !== hostname) return false;
      return login ? item.login === login || item.value === value : item.value === value;
    }
    return (
      item.value === value &&
      (item.hostname === hostname ||
        (copiedFrom && String(item.hostname || "").startsWith("search (")))
    );
  });

  let isDuplicate = false;
  if (existingIndex !== -1) {
    isDuplicate = true;
    entries[existingIndex] = {
      ...entries[existingIndex],
      kind,
      value,
      hostname,
      login: login || entries[existingIndex].login || "",
      url: url || entries[existingIndex].url,
      label: rawEntry.label || entries[existingIndex].label,
      createdAt: rawEntry.createdAt || Date.now()
    };
  } else {
    const entry = {
      id: crypto.randomUUID(),
      kind,
      value,
      label: String(rawEntry.label || (kind === "password" ? "Password" : "API Key")),
      hostname,
      url,
      createdAt: Number(rawEntry.createdAt) || Date.now()
    };
    if (kind === "password" && login) entry.login = login;
    entries.unshift(entry);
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
      kind: "api_key",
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

const MESSAGE_HANDLERS = {
  RECORD_COPY: async (message) => {
    await recordCopySource(message.source);
    return { ok: true };
  },
  RECORD_LOGIN: async (message) => {
    await recordLoginHint(message.hostname, message.login);
    return { ok: true };
  },
  SAVE_SECRET: (message) => saveEntry(message.entry)
};

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  const handler = MESSAGE_HANDLERS[message?.type];
  if (!handler) return false;

  (async () => {
    try {
      sendResponse(await handler(message));
    } catch (err) {
      console.error(`Paste Key Vault: ${message.type} failed`, err);
      sendResponse({ saved: false, ok: false, error: err?.message || "Request failed" });
    }
  })();

  return true;
});

chrome.runtime.onInstalled.addListener(async () => {
  await clearBadge();
});
