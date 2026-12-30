(function (root) {
  const CSV_HEADERS = ["name", "url", "username", "password", "note"];

  function escapeCsvField(raw) {
    const str = String(raw ?? "");
    if (/[",\r\n]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
    return str;
  }

  function formatNote(entry) {
    const kind = entry.kind === "password" ? "password" : "api_key";
    const parts = [`kind=${kind}`];
    if (entry.label) parts.push(`label=${entry.label}`);
    if (entry.createdAt) parts.push(`createdAt=${new Date(entry.createdAt).toISOString()}`);
    return parts.join("; ");
  }

  function parseNote(note) {
    const result = { kind: "", label: "", createdAt: 0 };
    if (!note) return result;
    for (const part of String(note).split(";")) {
      const idx = part.indexOf("=");
      if (idx === -1) continue;
      const key = part.slice(0, idx).trim().toLowerCase();
      const val = part.slice(idx + 1).trim();
      if (key === "kind" && (val === "password" || val === "api_key")) result.kind = val;
      if (key === "label") result.label = val;
      if (key === "createdat") {
        const ms = Date.parse(val);
        if (!Number.isNaN(ms)) result.createdAt = ms;
      }
    }
    return result;
  }

  function toCsv(entries) {
    const rows = [CSV_HEADERS.join(",")];
    for (const entry of entries) {
      const hostname = String(entry.hostname || "unknown");
      const url = entry.url || (hostname !== "unknown" && !hostname.startsWith("search (") ? `https://${hostname}` : "");
      rows.push(
        [
          hostname,
          url,
          entry.login || "",
          entry.value || "",
          formatNote(entry)
        ]
          .map(escapeCsvField)
          .join(",")
      );
    }
    return rows.join("\r\n");
  }

  function parseCsvRows(text) {
    const clean = String(text || "").replace(/^\uFEFF/, "");
    const rows = [];
    let row = [];
    let field = "";
    let inQuotes = false;

    for (let i = 0; i < clean.length; i += 1) {
      const ch = clean[i];
      if (inQuotes) {
        if (ch === '"') {
          if (clean[i + 1] === '"') {
            field += '"';
            i += 1;
          } else {
            inQuotes = false;
          }
        } else {
          field += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        row.push(field);
        field = "";
      } else if (ch === "\r" || ch === "\n") {
        if (ch === "\r" && clean[i + 1] === "\n") i += 1;
        row.push(field);
        field = "";
        if (row.some((cell) => cell !== "")) rows.push(row);
        row = [];
      } else {
        field += ch;
      }
    }

    row.push(field);
    if (row.some((cell) => cell !== "")) rows.push(row);
    return rows;
  }

  function hostnameFromUrl(url) {
    try {
      return new URL(url).hostname || "";
    } catch {
      return "";
    }
  }

  function normalizeEntry(raw) {
    if (!raw || typeof raw !== "object") return null;
    const value = String(raw.value ?? raw.password ?? raw.login_password ?? "").trim();
    if (!value) return null;

    const url = String(raw.url ?? raw.login_uri ?? "").trim();
    const hostname = String(raw.hostname ?? raw.name ?? "").trim() || hostnameFromUrl(url) || "unknown";
    const login = String(raw.login ?? raw.username ?? raw.login_username ?? "").trim();
    const noteMeta = parseNote(raw.note ?? raw.notes ?? raw.login_notes);
    const kind =
      raw.kind === "password" || raw.kind === "api_key"
        ? raw.kind
        : noteMeta.kind || (login ? "password" : "api_key");
    const label = String(raw.label || noteMeta.label || (kind === "password" ? "Password" : "API Key"));
    const createdAt = Number(raw.createdAt) || noteMeta.createdAt || Date.now();

    const entry = {
      id: typeof raw.id === "string" && raw.id ? raw.id : globalThis.crypto.randomUUID(),
      kind,
      value,
      label,
      hostname,
      url,
      createdAt
    };
    if (kind === "password" && login) entry.login = login;
    return entry;
  }

  function fromCsv(text) {
    const rows = parseCsvRows(text);
    if (rows.length < 2) return [];

    const headers = rows[0].map((h) => h.trim().toLowerCase());
    const entries = [];
    for (let i = 1; i < rows.length; i += 1) {
      const record = {};
      for (let c = 0; c < headers.length; c += 1) {
        record[headers[c]] = rows[i][c] ?? "";
      }
      const entry = normalizeEntry(record);
      if (entry) entries.push(entry);
    }
    return entries;
  }

  function toJson(entries) {
    return JSON.stringify(
      {
        version: 1,
        exportedAt: new Date().toISOString(),
        entries
      },
      null,
      2
    );
  }

  function fromJson(text) {
    const parsed = JSON.parse(String(text || ""));
    const list = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.entries)
        ? parsed.entries
        : Array.isArray(parsed?.items)
          ? parsed.items
          : [];
    return list.map(normalizeEntry).filter(Boolean);
  }

  function mergeEntries(existing, incoming) {
    const merged = existing.map((item) => ({ ...item }));
    let added = 0;
    let updated = 0;

    for (const entry of incoming) {
      const idx = merged.findIndex((item) => {
        const itemKind = item.kind === "password" ? "password" : "api_key";
        if (itemKind !== entry.kind || item.hostname !== entry.hostname) return false;
        if (entry.kind === "password" && entry.login) {
          return item.login === entry.login || item.value === entry.value;
        }
        return item.value === entry.value;
      });
      if (idx !== -1) {
        const current = merged[idx];
        merged[idx] = {
          ...current,
          ...entry,
          id: current.id,
          url: entry.url || current.url,
          login: entry.login || current.login
        };
        if (!merged[idx].login) delete merged[idx].login;
        updated += 1;
      } else {
        merged.unshift(entry);
        added += 1;
      }
    }

    return { entries: merged, added, updated };
  }

  const api = { toCsv, fromCsv, toJson, fromJson, mergeEntries };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.PasteKeyVaultIO = api;
})(typeof globalThis !== "undefined" ? globalThis : window);
