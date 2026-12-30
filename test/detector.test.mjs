import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { detect, detectFromSearchUrl } = require("../detector.js");

const cases = [
  ["AI Router key", "sk-air-abc123def456", {}, "AI Router API Key"],
  ["OpenRouter key", "sk-or-v1-abc123def456ghi789", {}, "OpenRouter API Key"],
  ["OpenAI key", "sk-proj-abc123DEF456ghi789JKL012mno", {}, "OpenAI API Key"],
  ["Anthropic key", "sk-ant-api03-abcdefghijklmnopqrstuvwx", {}, "Anthropic API Key"],
  ["GitHub token", "ghp_1234567890abcdefghijklmnop", {}, "GitHub Token"],
  ["GitLab token", "glpat-1234567890abcdefghij", {}, "GitLab Token"],
  ["AWS access key", "AKIAIOSFODNN7EXAMPLE", {}, "AWS Access Key"],
  ["Stripe key", "sk_test_51N9xAbCdEfGhIjKlMnOpQrStUv", {}, "Stripe Key"],
  ["Google key", "AIzaSyDummyKeyValueForTesting123456789", {}, "Google API Key"],
  ["Slack token", "xoxb-1234567890-1234567890-abcdef", {}, "Slack Token"],
  ["Perplexity key", "pplx-1234567890abcdefghij", {}, "Perplexity API Key"],
  ["Supabase key", "sbp_1234567890abcdefghij", {}, "Supabase Key"],
  ["Bearer token", "Bearer abcdefghijklmnopqrstuvwxyz123456", {}, "Bearer Token"],
  ["Unknown vendor prefix", "sk-custom-9a8b7c6d5e4f3g2h", {}, "API Key"],
  ["Key hinted input", "my-secret-1234", { name: "api_key" }, "API Key"],
  ["Generic high-entropy key", "aB3$dE5fG7hI9jK1lM2nO4pQ", {}, "Possible API Key"]
];

for (const [name, input, hints, expectedLabel] of cases) {
  const result = detect(input, hints);
  assert.ok(result, `Expected match for ${name}`);
  assert.equal(result.label, expectedLabel, `Wrong label for ${name}`);
}

const bearer = detect("Bearer abcdefghijklmnopqrstuvwxyz123456");
assert.equal(bearer.value, "abcdefghijklmnopqrstuvwxyz123456", "Bearer prefix should be stripped");

const nonSecrets = [
  ["short word", "hello", {}],
  ["password field", "hunter2!", { type: "password" }],
  ["normal sentence", "how to center a div in css", {}],
  ["hyphenated slug", "key-management-guide", {}],
  ["url", "https://example.com/some/very/long/path?foo=bar123456789", {}],
  ["email", "someone.very.long.email@example.com", {}],
  ["empty string", "   ", {}]
];

for (const [name, input, hints] of nonSecrets) {
  assert.equal(detect(input, hints), null, `Expected null for ${name}`);
}

const googleHit = detectFromSearchUrl(
  "https://www.google.com/search?q=sk-air-abc123def456xyz789&oq=sk-air"
);
assert.ok(googleHit, "Expected Google search URL with sk-air key to be intercepted");
assert.equal(googleHit.label, "AI Router API Key");
assert.equal(googleHit.value, "sk-air-abc123def456xyz789");
assert.equal(googleHit.hostname, "search (www.google.com)");

const ddgHit = detectFromSearchUrl("https://duckduckgo.com/?q=ghp_1234567890abcdefghijklmnop");
assert.ok(ddgHit, "Expected DuckDuckGo search URL with ghp_ token to be intercepted");

const normalSearch = detectFromSearchUrl("https://www.google.com/search?q=best+coffee+shops");
assert.equal(normalSearch, null, "Normal search should not be intercepted");

console.log(`PASS: ${cases.length + nonSecrets.length + 6} detector assertions`);
