"use strict";

const { execFileSync } = require("node:child_process");

// overrides cannot fix npm's bundled dependencies
const BUNDLED_NPM = "node_modules/npm/";
const SERIOUS = new Set(["high", "critical"]);

// A string in "via" only points to another entry
function isSource(vulnerability) {
  return vulnerability.via.some((v) => typeof v === "object");
}

function isOutsideBundledNpm(vulnerability) {
  return vulnerability.nodes.some((path) => !path.startsWith(BUNDLED_NPM));
}

function blockingVulnerabilities(report) {
  return Object.values(report.vulnerabilities)
    .filter(isSource)
    .filter((v) => SERIOUS.has(v.severity) || isOutsideBundledNpm(v))
    .map((v) => v.name);
}

function main() {
  let output;
  try {
    output = execFileSync("npm", ["audit", "--omit=dev", "--json"], {
      encoding: "utf8",
    });
  } catch (error) {
    // npm audit exits with code 1 when it finds anything
    output = error.stdout;
  }
  const report = JSON.parse(output);
  const blocking = blockingVulnerabilities(report);
  if (blocking.length > 0) {
    console.error(`Blocking vulnerabilities: ${blocking.join(", ")}`);
    process.exit(1);
  }
  const total = Object.keys(report.vulnerabilities).length;
  console.log(`No blocking vulnerabilities (${total} entries in the report)`);
}

// Tests load this file too; only a direct start runs the check
if (require.main === module) main();

module.exports = { blockingVulnerabilities };
