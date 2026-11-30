"use strict";
const { test } = require("node:test");
const assert = require("node:assert");
const { blockingVulnerabilities } = require("../scripts/audit-check");

// Only the fields of the `npm audit --json` report that the check reads
function advisory(name, severity, nodes) {
  return { name, severity, nodes, via: [{ title: "test advisory", severity }] };
}
function chain(name, nodes) {
  return { name, severity: "moderate", nodes, via: ["npm"] };
}
function report(...entries) {
  return { vulnerabilities: Object.fromEntries(entries.map((e) => [e.name, e])) };
}

test("moderate inside the bundled npm does not block", () => {
  const r = report(advisory("glob", "moderate", ["node_modules/npm/node_modules/glob"]));
  assert.deepStrictEqual(blockingVulnerabilities(r), []);
});

test("high inside the bundled npm blocks", () => {
  const r = report(advisory("undici", "high", ["node_modules/npm/node_modules/undici"]));
  assert.deepStrictEqual(blockingVulnerabilities(r), ["undici"]);
});

test("moderate outside the bundled npm blocks", () => {
  const r = report(advisory("body-parser", "moderate", ["node_modules/body-parser"]));
  assert.deepStrictEqual(blockingVulnerabilities(r), ["body-parser"]);
});

test("a package that only depends on a vulnerable one does not block", () => {
  const r = report(chain("node-red", ["node_modules/node-red"]));
  assert.deepStrictEqual(blockingVulnerabilities(r), []);
});
