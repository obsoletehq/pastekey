const STORAGE_KEY = "entries";
const THEME_KEY = "theme";

// Phosphor-style geometric SVG path bodies (256x256 viewBox).
const ICONS = {
  moon: '<path d="M210.69,158.18A96,96,0,0,1,97.82,45.31a96,96,0,1,0,112.87,112.87Z"/>',
  sun: '<circle cx="128" cy="128" r="56"/><line x1="128" y1="24" x2="128" y2="44"/><line x1="128" y1="212" x2="128" y2="232"/><line x1="24" y1="128" x2="44" y2="128"/><line x1="212" y1="128" x2="232" y2="128"/><line x1="54.5" y1="54.5" x2="68.6" y2="68.6"/><line x1="187.4" y1="187.4" x2="201.5" y2="201.5"/><line x1="201.5" y1="54.5" x2="187.4" y2="68.6"/><line x1="68.6" y1="187.4" x2="54.5" y2="201.5"/>',
  eye: '<path d="M128,56C48,56,16,128,16,128s32,72,112,72,112-72,112-72S208,56,128,56Z"/><circle cx="128" cy="128" r="36"/>',
  eyeSlash:
    '<line x1="48" y1="40" x2="208" y2="216"/><path d="M154.91,157.6a36,36,0,0,1-53.82-59.2"/><path d="M74,68.6C33.23,89.24,16,128,16,128s32,72,112,72a118.05,118.05,0,0,0,54-12.6"/><path d="M208.61,169.1C230.41,149.58,240,128,240,128S208,56,128,56a126,126,0,0,0-20.68,1.68"/>',
  copy: '<rect x="88" y="40" width="128" height="128" rx="12"/><path d="M168,168v36a12,12,0,0,1-12,12H52a12,12,0,0,1-12-12V100A12,12,0,0,1,52,88H88"/>',
  check: '<polyline points="40 144 96 200 224 72"/>',
  trash:
    '<line x1="216" y1="56" x2="40" y2="56"/><line x1="104" y1="104" x2="104" y2="168"/><line x1="152" y1="104" x2="152" y2="168"/><path d="M200,56V208a8,8,0,0,1-8,8H64a8,8,0,0,1-8-8V56"/><path d="M168,56V40a16,16,0,0,0-16-16H104A16,16,0,0,0,88,40V56"/>',
  external:
    '<polyline points="168 40 216 40 216 88"/><line x1="136" y1="120" x2="216" y2="40"/><path d="M184,144v64a8,8,0,0,1-8,8H48a8,8,0,0,1-8-8V80a8,8,0,0,1,8-8h64"/>',
  user:
    '<circle cx="128" cy="96" r="48"/><path d="M40,216c16-40,50-64,88-64s72,24,88,64"/>',
  upload:
    '<polyline points="86 82 128 40 170 82"/><line x1="128" y1="152" x2="128" y2="40"/><path d="M216,152v56a8,8,0,0,1-8,8H48a8,8,0,0,1-8-8V152"/>',
  download:
    '<polyline points="86 110 128 152 170 110"/><line x1="128" y1="40" x2="128" y2="152"/><path d="M216,152v56a8,8,0,0,1-8,8H48a8,8,0,0,1-8-8V152"/>'
};

const state = {
  entries: [],
  query: "",
  revealedIds: new Set()
};

const dateFormatter = new Intl.DateTimeFormat(undefined, {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit"
});

const entriesList = document.getElementById("entries-list");
const emptyState = document.getElementById("empty-state");
const searchInput = document.getElementById("search-input");
const themeToggle = document.getElementById("theme-toggle");
const importBtn = document.getElementById("import-btn");
const importInput = document.getElementById("import-input");
const exportBtn = document.getElementById("export-btn");
const exportMenu = document.getElementById("export-menu");

importBtn?.appendChild(createIcon("upload"));
exportBtn?.appendChild(createIcon("download"));

function createIcon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 256 256");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "18");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = ICONS[name] || "";
  return svg;
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function iconButton(iconName, label, extraClass = "") {
  const btn = el("button", `icon-btn ${extraClass}`.trim());
  btn.type = "button";
  btn.setAttribute("aria-label", label);
  btn.title = label;
  btn.appendChild(createIcon(iconName));
  return btn;
}

function applyTheme(theme) {
  const isDark = theme === "dark";
  document.documentElement.dataset.theme = isDark ? "dark" : "light";
  if (themeToggle) {
    const label = `Switch to ${isDark ? "light" : "dark"} theme`;
    themeToggle.setAttribute("aria-label", label);
    themeToggle.title = label;
    themeToggle.replaceChildren(createIcon(isDark ? "sun" : "moon"));
  }
}

function maskValue(value, kind) {
  if (kind === "password") return "•".repeat(Math.min(16, Math.max(8, value.length)));
  if (value.length <= 8) return "•".repeat(value.length);
  return `${value.slice(0, 4)}${"•".repeat(Math.min(20, value.length - 8))}${value.slice(-4)}`;
}

function isSafeHttpUrl(url) {
  try {
    const { protocol } = new URL(url);
    return protocol === "https:" || protocol === "http:";
  } catch {
    return false;
  }
}

async function saveEntries(entries) {
  state.entries = entries;
  await chrome.storage.local.set({ [STORAGE_KEY]: entries });
  await chrome.action.setBadgeText({ text: "" });
  render();
}

function getFilteredEntries() {
  const q = state.query.trim().toLowerCase();
  if (!q) return state.entries;
  return state.entries.filter((entry) =>
    [entry.hostname, entry.login, entry.label, entry.url, entry.value].some((field) =>
      String(field || "").toLowerCase().includes(q)
    )
  );
}

function attachCopyFeedback(btn, text, defaultLabel) {
  let resetTimer = null;
  btn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(text);
      btn.classList.add("is-copied");
      btn.replaceChildren(createIcon("check"));
      btn.title = "Copied";
      if (resetTimer) clearTimeout(resetTimer);
      resetTimer = setTimeout(() => {
        btn.classList.remove("is-copied");
        btn.replaceChildren(createIcon("copy"));
        btn.title = defaultLabel;
        resetTimer = null;
      }, 1500);
    } catch (err) {
      console.error("Failed to copy", err);
    }
  });
}

function buildEntryRow(entry) {
  const li = el("li", "entry-row");
  const meta = el("div", "entry-meta");

  const hostname = String(entry.hostname || "unknown");
  const hasRealDomain = hostname !== "unknown" && !hostname.startsWith("search (");
  const href = isSafeHttpUrl(entry.url) ? entry.url : hasRealDomain ? `https://${hostname}` : "";

  if (href) {
    const link = el("a", "domain-link", hostname);
    link.href = href;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.title = href;
    link.appendChild(createIcon("external"));
    meta.appendChild(link);
  } else {
    meta.appendChild(el("span", "domain-link", hostname));
  }

  meta.appendChild(
    el("span", "timestamp", entry.createdAt ? dateFormatter.format(entry.createdAt) : "")
  );

  const main = el("div", "entry-main");
  const isRevealed = state.revealedIds.has(entry.id);
  const valueEl = el("code", "secret-value", isRevealed ? entry.value : maskValue(entry.value, entry.kind));

  const actions = el("div", "actions");

  const toggleBtn = iconButton(isRevealed ? "eyeSlash" : "eye", isRevealed ? "Hide key" : "Show key");
  toggleBtn.addEventListener("click", () => {
    if (state.revealedIds.has(entry.id)) {
      state.revealedIds.delete(entry.id);
    } else {
      state.revealedIds.add(entry.id);
    }
    render();
  });

  const copyBtn = iconButton("copy", "Copy value");
  attachCopyFeedback(copyBtn, entry.value, "Copy value");

  const deleteBtn = iconButton("trash", "Delete", "is-danger");
  deleteBtn.addEventListener("click", async () => {
    state.revealedIds.delete(entry.id);
    await saveEntries(state.entries.filter((item) => item.id !== entry.id));
  });

  actions.append(toggleBtn, copyBtn, deleteBtn);
  main.append(valueEl, actions);

  if (entry.kind === "password" && entry.login) {
    const loginRow = el("div", "login-row");
    loginRow.appendChild(createIcon("user"));
    loginRow.appendChild(el("span", "", entry.login));
    const copyLoginBtn = iconButton("copy", "Copy login", "login-copy");
    attachCopyFeedback(copyLoginBtn, entry.login, "Copy login");
    loginRow.appendChild(copyLoginBtn);
    li.append(meta, loginRow, main);
  } else {
    li.append(meta, main);
  }
  return li;
}

function render() {
  const filtered = getFilteredEntries();
  entriesList.replaceChildren(...filtered.map(buildEntryRow));

  const total = state.entries.length;
  searchInput.placeholder = `Search website, login, or value... ${total} saved.`;

  emptyState.hidden = filtered.length > 0;
  emptyState.textContent =
    total === 0
      ? "No saved keys or passwords yet. Paste an API key or sign in on any website and it will show up here."
      : "No saved items match your current filter.";
}

searchInput.addEventListener("input", () => {
  state.query = searchInput.value;
  render();
});

function downloadFile(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = el("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function closeExportMenu() {
  if (!exportMenu || !exportBtn) return;
  exportMenu.hidden = true;
  exportBtn.setAttribute("aria-expanded", "false");
}

importBtn?.addEventListener("click", () => {
  importInput?.click();
});

importInput?.addEventListener("change", async () => {
  const file = importInput.files?.[0];
  importInput.value = "";
  if (!file || !globalThis.PasteKeyVaultIO) return;

  try {
    const text = await file.text();
    const isJson = file.name.toLowerCase().endsWith(".json") || text.trimStart().startsWith("[") || text.trimStart().startsWith("{");
    const imported = isJson
      ? globalThis.PasteKeyVaultIO.fromJson(text)
      : globalThis.PasteKeyVaultIO.fromCsv(text);
    const { entries } = globalThis.PasteKeyVaultIO.mergeEntries(state.entries, imported);
    await saveEntries(entries);
  } catch (err) {
    console.error("Import failed", err);
    alert("Could not import file. Make sure it is a valid .csv or .json export.");
  }
});

exportBtn?.addEventListener("click", (event) => {
  event.stopPropagation();
  const nextHidden = !exportMenu.hidden;
  exportMenu.hidden = nextHidden;
  exportBtn.setAttribute("aria-expanded", String(!nextHidden));
});

exportMenu?.addEventListener("click", (event) => {
  const item = event.target.closest(".menu-item");
  if (!item || !globalThis.PasteKeyVaultIO) return;
  const format = item.dataset.format;
  const dateStamp = new Date().toISOString().slice(0, 10);
  if (format === "csv") {
    downloadFile(
      `paste-key-vault-${dateStamp}.csv`,
      globalThis.PasteKeyVaultIO.toCsv(state.entries),
      "text/csv;charset=utf-8"
    );
  } else if (format === "json") {
    downloadFile(
      `paste-key-vault-${dateStamp}.json`,
      globalThis.PasteKeyVaultIO.toJson(state.entries),
      "application/json;charset=utf-8"
    );
  }
  closeExportMenu();
});

document.addEventListener("click", (event) => {
  if (!exportMenu || exportMenu.hidden) return;
  if (!event.target.closest(".export-wrap")) closeExportMenu();
});

themeToggle?.addEventListener("click", async () => {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  applyTheme(next);
  await chrome.storage.local.set({ [THEME_KEY]: next });
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "local") return;
  if (changes[THEME_KEY]) applyTheme(changes[THEME_KEY].newValue);
  if (!changes[STORAGE_KEY]) return;
  state.entries = Array.isArray(changes[STORAGE_KEY].newValue)
    ? changes[STORAGE_KEY].newValue
    : [];
  render();
});

(async () => {
  const data = await chrome.storage.local.get([STORAGE_KEY, THEME_KEY]);
  const preferred = globalThis.matchMedia?.("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
  applyTheme(data[THEME_KEY] === "dark" || data[THEME_KEY] === "light" ? data[THEME_KEY] : preferred);
  state.entries = Array.isArray(data[STORAGE_KEY]) ? data[STORAGE_KEY] : [];
  render();
})();
