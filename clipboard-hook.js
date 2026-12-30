(() => {
  function report(text) {
    const value = typeof text === "string" ? text : String(text);
    if (!value.trim()) return;
    try {
      window.postMessage({ __pasteKeyVaultCopy: true, text: value }, window.location.origin);
    } catch {
      // Never break the host page's copy action.
    }
  }

  // Hook modern Clipboard API (used by most dashboard Copy buttons).
  if (typeof Clipboard !== "undefined" && Clipboard.prototype?.writeText) {
    const originalWriteText = Clipboard.prototype.writeText;
    Clipboard.prototype.writeText = function (text) {
      report(text);
      return originalWriteText.call(this, text);
    };
  } else if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
    const originalWriteText = navigator.clipboard.writeText.bind(navigator.clipboard);
    navigator.clipboard.writeText = function (text) {
      report(text);
      return originalWriteText(text);
    };
  }

  // Hook clipboardData.setData used by copy-to-clipboard / execCommand("copy").
  if (typeof DataTransfer !== "undefined" && DataTransfer.prototype?.setData) {
    let inCopyEvent = false;
    let resetTimer = null;
    const markCopy = () => {
      inCopyEvent = true;
      if (resetTimer) clearTimeout(resetTimer);
      resetTimer = setTimeout(() => {
        inCopyEvent = false;
        resetTimer = null;
      }, 0);
    };
    document.addEventListener("copy", markCopy, true);
    document.addEventListener("cut", markCopy, true);

    const originalSetData = DataTransfer.prototype.setData;
    DataTransfer.prototype.setData = function (format, data) {
      if (inCopyEvent && /^text(?:\/plain)?$/i.test(String(format || ""))) {
        report(data);
      }
      return originalSetData.call(this, format, data);
    };
  }
})();
