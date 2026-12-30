(function (root) {
  // Specific vendor prefixes first so generic sk-* rules never mislabel known keys.
  const SECRET_PATTERNS = [
    { label: "AI Router API Key", regex: /\bsk-air-[A-Za-z0-9_-]{8,}\b/ },
    { label: "Anthropic API Key", regex: /\bsk-ant-[A-Za-z0-9_-]{12,}\b/ },
    { label: "OpenRouter API Key", regex: /\bsk-or-(?:v\d+-)?[A-Za-z0-9_-]{12,}\b/ },
    {
      label: "OpenAI API Key",
      regex: /\bsk-(?:(?:proj|svcacct|admin)-[A-Za-z0-9_-]{20,}|[A-Za-z0-9]{20,})\b/
    },
    { label: "GitHub Fine-Grained Token", regex: /\bgithub_pat_[A-Za-z0-9_]{22,}\b/ },
    { label: "GitHub Token", regex: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/ },
    { label: "GitLab Token", regex: /\bglpat-[A-Za-z0-9_-]{20,}\b/ },
    {
      label: "AWS Access Key",
      regex: /\b(?:A3T[A-Z0-9]|AKIA|ABIA|ACCA|AGPA|AIDA|AIPA|AKPA|ANPA|ANVA|APKA|AROA|ASIA)[0-9A-Z]{16}\b/
    },
    { label: "Stripe Key", regex: /\b(?:sk|pk|rk)_(?:live|test)_[A-Za-z0-9]{20,}\b/ },
    { label: "Google API Key", regex: /\bAIza[0-9A-Za-z_-]{30,}\b/ },
    { label: "Google OAuth Token", regex: /\bya29\.[0-9A-Za-z._-]{20,}\b/ },
    { label: "Slack Token", regex: /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/ },
    { label: "Groq API Key", regex: /\bgsk_[A-Za-z0-9]{20,}\b/ },
    { label: "HuggingFace Token", regex: /\bhf_[A-Za-z0-9]{20,}\b/ },
    { label: "Replicate Token", regex: /\br8_[A-Za-z0-9]{20,}\b/ },
    { label: "xAI API Key", regex: /\bxai-[A-Za-z0-9]{20,}\b/ },
    { label: "Perplexity API Key", regex: /\bpplx-[A-Za-z0-9]{20,}\b/ },
    { label: "Firecrawl API Key", regex: /\bfc-[A-Za-z0-9]{20,}\b/ },
    { label: "Tavily API Key", regex: /\btvly-[A-Za-z0-9_-]{20,}\b/ },
    { label: "Resend API Key", regex: /\bre_[A-Za-z0-9_]{20,}\b/ },
    { label: "SendGrid API Key", regex: /\bSG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}\b/ },
    { label: "Twilio API Key", regex: /\bSK[0-9a-fA-F]{32}\b/ },
    { label: "NPM Token", regex: /\bnpm_[A-Za-z0-9]{20,}\b/ },
    { label: "PyPI Token", regex: /\bpypi-[A-Za-z0-9_-]{30,}\b/ },
    { label: "Docker Hub Token", regex: /\bdckr_pat_[A-Za-z0-9_-]{20,}\b/ },
    { label: "Sentry Token", regex: /\bsntry[us]?_[A-Za-z0-9_]{20,}\b/ },
    { label: "Square Token", regex: /\bsq0(?:atp|csp)-[A-Za-z0-9_-]{20,}\b/ },
    { label: "DigitalOcean Token", regex: /\bdo[opr]_v1_[A-Za-z0-9]{20,}\b/ },
    { label: "Linear API Key", regex: /\blin_api_[A-Za-z0-9]{20,}\b/ },
    { label: "Notion Token", regex: /\b(?:ntn|secret)_[A-Za-z0-9]{20,}\b/ },
    { label: "Shopify Token", regex: /\bshp(?:at|ss|pa|ca)_[A-Fa-f0-9]{24,}\b/ },
    { label: "Supabase Key", regex: /\bsb(?:p|_(?:secret|publishable))_[A-Za-z0-9_-]{20,}\b/ },
    { label: "PlanetScale Token", regex: /\bpscale_tkn_[A-Za-z0-9_.-]{20,}\b/ },
    { label: "JWT Token", regex: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/ },
    { label: "Bearer Token", regex: /^Bearer\s+([A-Za-z0-9._~+/=-]{16,})$/i },
    {
      label: "API Key",
      regex: /\b(?:sk|pk|rk|ak|pat|tok|key|sec)[-_](?:[a-z0-9]{2,12}[-_])?[A-Za-z0-9_-]{12,}\b/i,
      requireDigitOrLong: true
    }
  ];

  const SECRET_FIELD_HINT = /(api[_-]?key|apikey|secret|token|auth|bearer|credential|access[_-]?key|private[_-]?key)/i;
  const MIN_GENERIC_LEN = 20;
  const MAX_GENERIC_LEN = 256;
  const MIN_KEY_HINT_LEN = 8;
  const MIN_SHANNON_ENTROPY = 3.5;

  const SEARCH_QUERY_PARAMS = ["q", "p", "query", "search", "text", "wd"];
  const SEARCH_HOST_PATTERN =
    /(?:^|\.)(?:google|bing|duckduckgo|yahoo|yandex|ecosia|startpage|search\.brave|brave|kagi|perplexity|baidu)\.[a-z.]+$/i;

  function isLikelyUrlOrEmail(text) {
    return /^(?:https?:\/\/|mailto:)/i.test(text) || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text);
  }

  function hasMixedCharClasses(text) {
    const classes =
      (/[a-z]/.test(text) ? 1 : 0) +
      (/[A-Z]/.test(text) ? 1 : 0) +
      (/[0-9]/.test(text) ? 1 : 0) +
      (/[^A-Za-z0-9]/.test(text) ? 1 : 0);
    return classes >= 3;
  }

  function shannonEntropy(text) {
    const counts = new Map();
    for (const ch of text) counts.set(ch, (counts.get(ch) || 0) + 1);
    let entropy = 0;
    for (const count of counts.values()) {
      const p = count / text.length;
      entropy -= p * Math.log2(p);
    }
    return entropy;
  }

  function detect(rawText, fieldHints = {}) {
    if (typeof rawText !== "string") return null;
    const text = rawText.trim();
    if (!text) return null;

    for (const rule of SECRET_PATTERNS) {
      const match = text.match(rule.regex);
      if (!match) continue;
      const value = rule.label === "Bearer Token" ? match[1] : match[0];
      // Skip plain hyphenated words like "key-management-guide".
      if (rule.requireDigitOrLong && !/\d/.test(value) && value.length < 24) continue;
      return { label: rule.label, value };
    }

    if (/\s/.test(text) || isLikelyUrlOrEmail(text) || text.length > MAX_GENERIC_LEN) return null;

    if (
      text.length >= MIN_GENERIC_LEN &&
      (hasMixedCharClasses(text) || shannonEntropy(text) >= MIN_SHANNON_ENTROPY)
    ) {
      return { label: "Possible API Key", value: text };
    }

    const fieldMeta = [
      fieldHints.name,
      fieldHints.id,
      fieldHints.placeholder,
      fieldHints.ariaLabel,
      fieldHints.autocomplete
    ]
      .filter(Boolean)
      .join(" ");

    if (SECRET_FIELD_HINT.test(fieldMeta) && text.length >= MIN_KEY_HINT_LEN) {
      return { label: "API Key", value: text };
    }

    return null;
  }

  function detectFromSearchUrl(rawUrl) {
    if (typeof rawUrl !== "string") return null;
    let parsed;
    try {
      parsed = new URL(rawUrl);
    } catch {
      return null;
    }
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    if (!SEARCH_HOST_PATTERN.test(parsed.hostname) && !/\/search(?:\/|$)/i.test(parsed.pathname)) {
      return null;
    }

    for (const param of SEARCH_QUERY_PARAMS) {
      const match = detect(parsed.searchParams.get(param) || "");
      if (match) {
        return { ...match, hostname: `search (${parsed.hostname})`, url: rawUrl };
      }
    }
    return null;
  }

  const api = { detect, detectFromSearchUrl };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.PasteKeyVaultDetector = api;
})(typeof globalThis !== "undefined" ? globalThis : window);
