# Paste Key Vault

A minimal Manifest V3 Chrome extension that catches pasted/searched API keys and typed passwords with their logins, stores them locally in your browser profile, and lets you view, search, copy, import, and export them.

<img width="1344" height="336" alt="obsolete-banner2" src="https://github.com/user-attachments/assets/71f7e079-05a7-42c2-8f8a-ecf912da3dd7" />

## How it works

- **API keys:** Detects common vendor prefixes (Anthropic, OpenAI, OpenRouter, AI Router `sk-air-`, GitHub, GitLab, AWS, Stripe, Google, Slack, Groq, HuggingFace, Replicate, xAI, Perplexity, Supabase, JWT, Bearer, and more), unknown prefixed keys, and high-entropy tokens when pasted into webpage inputs or searched from the address bar.
- **Source tracking:** Tracks the website you copied a key from via `copy`/`cut` events, `Clipboard.prototype.writeText`, and `DataTransfer.prototype.setData`, so pasting a key elsewhere or into the search bar saves the origin domain.
- **Search interception:** If a search URL contains an API key, the extension saves it and immediately redirects the tab to the vault instead of showing search results.
- **Passwords & logins:** Detects values typed into password fields (including fields toggled to `type="text"`), pairs them with the login/email from the form or prior step, and saves on form submit, `Enter`, submit-button click, or page navigation.
- **Vault UI:** Minimal single-column list with light/dark theme toggle, search, masked values (passwords fully hidden), one-click copy, clickable source domains, and inline SVG icons. Zero external dependencies or network requests.

## Setup

1. Clone this repository:
   ```sh
   git clone https://github.com/obsoletehq/pastekey.git
   ```
2. Open `chrome://extensions` in Chrome.
3. Enable **Developer mode** (top right).
4. Click **Load unpacked** and select the cloned `pastekey` folder.
5. Click the extension icon in the toolbar to open the vault.

## Import / Export

Use the upload and download buttons in the vault header:

- **`.csv`**: Compatible with Chrome passwords CSV, Bitwarden, and spreadsheets (`name,url,username,password,note`).
- **`.json`**: Lossless export/import format (`{ version, exportedAt, entries }`, bare arrays, or `{ items }`).

Imports merge into existing entries and deduplicate by type, domain, login, and value.

## Tests

```sh
node test/detector.test.mjs
node test/io.test.mjs
```

## Privacy & Security Notes

- Everything stays in `chrome.storage.local` (saved entries and theme) and `chrome.storage.session` (temporary copy sources and login hints cleared when the browser closes). No data leaves your browser.
- Saved values are stored **unencrypted** in your local Chrome profile. Do not use this for high-value production credentials on a shared computer.
- Chrome MV3 does not allow regular unpacked extensions to cancel the initial outbound HTTP request when you press Enter in the address bar; the extension intercepts `onBeforeNavigate` and redirects the tab to the vault as early as Chrome permits.
