(() => {
  const TOAST_ID = "paste-key-vault-toast";
  const TOAST_DURATION_MS = 2600;
  const MIN_PASSWORD_LEN = 4;
  const MAX_PASSWORD_LEN = 256;
  const LOGIN_HINT_RE = /(email|e-mail|user(?:name)?|login|account|identifier|phone)/i;
  const SUBMIT_LABEL_RE =
    /^(?:log\s*in|sign\s*in|sign\s*up|register|continue|next|submit|create\s*account|save|reset\s*password|change\s*password)$/i;

  let toastTimer = null;
  let loginTimer = null;
  let lastSavedSignature = "";
  let lastRecordedLogin = "";
  let cachedLogin = "";
  let lastTypedPasswordInput = null;
  const seenPasswordInputs = new WeakSet();

  function readFieldHints(target) {
    if (!target || typeof target.getAttribute !== "function") return {};
    return {
      type: target.type || target.getAttribute("type") || "",
      name: target.name || target.getAttribute("name") || "",
      id: target.id || "",
      placeholder: target.placeholder || target.getAttribute("placeholder") || "",
      ariaLabel: target.getAttribute("aria-label") || "",
      autocomplete: target.getAttribute("autocomplete") || ""
    };
  }

  function isPasswordInput(el) {
    if (!el || el.tagName !== "INPUT") return false;
    const type = String(el.type || "").toLowerCase();
    const ac = String(el.getAttribute("autocomplete") || "").toLowerCase();
    if (type === "password" || ac.includes("current-password") || ac.includes("new-password")) {
      seenPasswordInputs.add(el);
      return true;
    }
    return seenPasswordInputs.has(el);
  }

  function isCandidateLoginInput(el) {
    if (!el || el.tagName !== "INPUT" || isPasswordInput(el)) return false;
    const type = String(el.type || "text").toLowerCase();
    if (!["text", "email", "tel", "url", "search"].includes(type)) return false;
    if (el.disabled || el.readOnly || !el.value || !el.value.trim()) return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function scoreLoginInput(el) {
    const type = String(el.type || "").toLowerCase();
    const ac = String(el.getAttribute("autocomplete") || "").toLowerCase();
    const meta = [
      el.name,
      el.id,
      el.placeholder,
      el.getAttribute("aria-label")
    ]
      .filter(Boolean)
      .join(" ");

    if (ac.includes("username") || ac.includes("email")) return 4;
    if (type === "email") return 3;
    if (LOGIN_HINT_RE.test(meta)) return 2;
    return 1;
  }

  function findLoginForPassword(passwordEl) {
    const scope = passwordEl?.form || document;
    const inputs = Array.from(scope.querySelectorAll("input")).filter(isCandidateLoginInput);

    let best = null;
    let bestScore = 0;
    for (const input of inputs) {
      const score = scoreLoginInput(input);
      if (score > bestScore) {
        best = input;
        bestScore = score;
      }
    }

    if (best && bestScore >= 2) return best.value.trim();
    if (cachedLogin) return cachedLogin;

    if (passwordEl) {
      const preceding = inputs.filter(
        (input) => input.compareDocumentPosition(passwordEl) & Node.DOCUMENT_POSITION_FOLLOWING
      );
      if (preceding.length > 0) return preceding[preceding.length - 1].value.trim();
    }

    return best ? best.value.trim() : "";
  }

  function readCopiedText(event) {
    const fromClipboard = event.clipboardData?.getData("text");
    if (fromClipboard) return fromClipboard;

    const target = event.target;
    if (
      target &&
      (target.tagName === "INPUT" || target.tagName === "TEXTAREA") &&
      typeof target.selectionStart === "number" &&
      typeof target.selectionEnd === "number"
    ) {
      return target.value.slice(target.selectionStart, target.selectionEnd);
    }

    return globalThis.getSelection?.()?.toString() || "";
  }

  function showToast(message) {
    let toast = document.getElementById(TOAST_ID);
    if (!toast) {
      toast = document.createElement("div");
      toast.id = TOAST_ID;
      Object.assign(toast.style, {
        position: "fixed",
        right: "20px",
        bottom: "20px",
        zIndex: "2147483647",
        padding: "10px 16px",
        borderRadius: "9999px",
        background: "#111113",
        color: "#fcfcfd",
        fontFamily: "'Instrument Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
        fontSize: "13px",
        fontWeight: "500",
        lineHeight: "1.4",
        boxShadow: "0 8px 24px rgba(17, 17, 19, 0.2)",
        border: "1px solid #2e2e32",
        pointerEvents: "none",
        transition: "opacity 0.2s ease",
        opacity: "0"
      });
      document.documentElement.appendChild(toast);
    }

    toast.textContent = message;
    requestAnimationFrame(() => {
      toast.style.opacity = "1";
    });

    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.style.opacity = "0";
    }, TOAST_DURATION_MS);
  }

  function recordCopiedText(text, fieldHints = {}) {
    const detector = globalThis.PasteKeyVaultDetector;
    if (!detector) return;

    const match = detector.detect(text, fieldHints);
    if (!match) return;

    chrome.runtime
      .sendMessage({
        type: "RECORD_COPY",
        source: {
          value: match.value,
          hostname: location.hostname || "unknown",
          url: location.href,
          copiedAt: Date.now()
        }
      })
      .catch(() => {});
  }

  function findActivePasswordInput(scope = document) {
    if (
      lastTypedPasswordInput &&
      lastTypedPasswordInput.isConnected &&
      lastTypedPasswordInput.value.length >= MIN_PASSWORD_LEN
    ) {
      return lastTypedPasswordInput;
    }
    const candidates = Array.from(scope.querySelectorAll("input")).filter(
      (el) => isPasswordInput(el) && el.value.length >= MIN_PASSWORD_LEN
    );
    return candidates[candidates.length - 1] || null;
  }

  async function savePasswordFromInput(passwordEl) {
    if (!passwordEl || !isPasswordInput(passwordEl)) return;
    const value = passwordEl.value;
    if (value.length < MIN_PASSWORD_LEN || value.length > MAX_PASSWORD_LEN) return;

    const login = findLoginForPassword(passwordEl);
    const hostname = location.hostname || "unknown";
    const signature = `${hostname}\0${login}\0${value}`;
    if (signature === lastSavedSignature) return;
    lastSavedSignature = signature;

    try {
      const result = await chrome.runtime.sendMessage({
        type: "SAVE_SECRET",
        entry: {
          kind: "password",
          value,
          login,
          label: "Password",
          hostname,
          url: location.href,
          createdAt: Date.now()
        }
      });
      if (result?.saved) {
        showToast(
          result.isDuplicate
            ? `Updated password for ${hostname}`
            : `Saved password for ${hostname}`
        );
      }
    } catch {
      lastSavedSignature = "";
    }
  }

  function handleCopyOrCut(event) {
    recordCopiedText(readCopiedText(event), readFieldHints(event.target));
  }

  window.addEventListener("message", (event) => {
    if (event.source !== window || event.origin !== location.origin) return;
    if (!event.data || event.data.__pasteKeyVaultCopy !== true) return;
    recordCopiedText(event.data.text);
  });

  document.addEventListener("copy", handleCopyOrCut, true);
  document.addEventListener("cut", handleCopyOrCut, true);

  document.addEventListener(
    "input",
    (event) => {
      const target = event.target;
      if (isPasswordInput(target)) {
        lastTypedPasswordInput = target;
        return;
      }
      if (isCandidateLoginInput(target) && scoreLoginInput(target) >= 2) {
        cachedLogin = target.value.trim();
        if (loginTimer) clearTimeout(loginTimer);
        loginTimer = setTimeout(() => {
          if (!cachedLogin || cachedLogin === lastRecordedLogin) return;
          lastRecordedLogin = cachedLogin;
          chrome.runtime
            .sendMessage({
              type: "RECORD_LOGIN",
              hostname: location.hostname || "unknown",
              login: cachedLogin
            })
            .catch(() => {});
        }, 300);
      }
    },
    true
  );

  document.addEventListener(
    "keydown",
    (event) => {
      if (event.key !== "Enter") return;
      if (isPasswordInput(event.target)) {
        savePasswordFromInput(event.target);
      }
    },
    true
  );

  document.addEventListener(
    "submit",
    (event) => {
      const form = event.target;
      const passwordEl =
        form && typeof form.querySelectorAll === "function"
          ? findActivePasswordInput(form)
          : findActivePasswordInput();
      if (passwordEl) savePasswordFromInput(passwordEl);
    },
    true
  );

  document.addEventListener(
    "click",
    (event) => {
      const btn = event.target?.closest?.("button, input[type='submit']");
      if (!btn) return;
      const label = (btn.innerText || btn.value || "").trim();
      const isSubmitBtn =
        String(btn.type || "").toLowerCase() === "submit" || SUBMIT_LABEL_RE.test(label);
      if (!isSubmitBtn) return;

      const scope = btn.form || document;
      const passwordEl = findActivePasswordInput(scope);
      if (passwordEl) savePasswordFromInput(passwordEl);
    },
    true
  );

  window.addEventListener("pagehide", () => {
    if (lastTypedPasswordInput) savePasswordFromInput(lastTypedPasswordInput);
  });

  document.addEventListener(
    "paste",
    async (event) => {
      const detector = globalThis.PasteKeyVaultDetector;
      if (!detector || !event.clipboardData) return;

      const text = event.clipboardData.getData("text");
      const match = detector.detect(text, readFieldHints(event.target));
      if (!match) return;

      const entry = {
        kind: "api_key",
        value: match.value,
        label: match.label,
        hostname: location.hostname || "unknown",
        url: location.href,
        createdAt: Date.now()
      };

      try {
        const result = await chrome.runtime.sendMessage({ type: "SAVE_SECRET", entry });
        if (result?.saved) {
          const site = result.hostname || entry.hostname;
          showToast(
            result.isDuplicate
              ? `Updated ${entry.label} for ${site}`
              : `Saved ${entry.label} for ${site}`
          );
        }
      } catch (err) {
        console.warn("Paste Key Vault: failed to save entry", err);
      }
    },
    true
  );
})();
