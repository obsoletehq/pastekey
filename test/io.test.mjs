import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { toCsv, fromCsv, toJson, fromJson, mergeEntries } = require("../io.js");

const sample = [
  {
    id: "1",
    kind: "api_key",
    label: "AI Router API Key",
    hostname: "api.example.org",
    url: "https://api.example.org/dashboard/api-keys",
    value: "sk-air-abc,123\"def",
    createdAt: 1700000000000
  },
  {
    id: "2",
    kind: "password",
    label: "Password",
    hostname: "example.com",
    url: "https://example.com/login",
    login: "alice@example.com",
    value: "sup3r;secret\nline2",
    createdAt: 1700000001000
  }
];

const csv = toCsv(sample);
const csvParsed = fromCsv(`\uFEFF${csv}`);
assert.equal(csvParsed.length, 2);
assert.equal(csvParsed[0].hostname, "api.example.org");
assert.equal(csvParsed[0].kind, "api_key");
assert.equal(csvParsed[0].value, "sk-air-abc,123\"def");
assert.equal(csvParsed[1].kind, "password");
assert.equal(csvParsed[1].login, "alice@example.com");
assert.equal(csvParsed[1].value, "sup3r;secret\nline2");

const chromeCsv = [
  "name,url,username,password,note",
  "github.com,https://github.com/login,bob,hunter2!,"
].join("\n");
const chromeParsed = fromCsv(chromeCsv);
assert.equal(chromeParsed.length, 1);
assert.equal(chromeParsed[0].kind, "password");
assert.equal(chromeParsed[0].login, "bob");
assert.equal(chromeParsed[0].value, "hunter2!");

const json = toJson(sample);
const jsonParsed = fromJson(json);
assert.equal(jsonParsed.length, 2);
assert.equal(jsonParsed[0].value, "sk-air-abc,123\"def");
assert.equal(jsonParsed[1].login, "alice@example.com");

const bareJson = fromJson(JSON.stringify(sample));
assert.equal(bareJson.length, 2);

const merged = mergeEntries(sample, [
  { ...sample[1], value: "new-password-123" },
  {
    id: "3",
    kind: "api_key",
    label: "API Key",
    hostname: "api.openai.com",
    url: "",
    value: "sk-proj-xyz123",
    createdAt: 1700000002000
  }
]);
assert.equal(merged.added, 1);
assert.equal(merged.updated, 1);
assert.equal(merged.entries.length, 3);

console.log("PASS: io CSV/JSON round-trip and merge assertions");
