(() => {
  const TOAST_ID = "paste-key-vault-toast";
  const TOAST_DURATION_MS = 2600;
  let toastTimer = null;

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
          label: match.label,
          hostname: location.hostname || "unknown",
          url: location.href,
          copiedAt: Date.now()
        }
      })
      .catch(() => {});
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
    "paste",
    async (event) => {
      const detector = globalThis.PasteKeyVaultDetector;
      if (!detector || !event.clipboardData) return;

      const text = event.clipboardData.getData("text");
      const match = detector.detect(text, readFieldHints(event.target));
      if (!match) return;

      const entry = {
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
