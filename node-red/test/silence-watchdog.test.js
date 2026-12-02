const { test } = require("node:test");
const assert = require("node:assert/strict");

const { createSilenceWatchdog } = require("../lib/silence-watchdog.js");

// In normal flow no 10 s window had 0 points (01.12.2026)
const LIMIT_MS = 30_000;

test("no alarm before the first signal, so a dead server gives no restart loop", () => {
  const watchdog = createSilenceWatchdog(LIMIT_MS);

  assert.equal(watchdog.check(10 * 60_000), null);
});

test("each signal starts the silence again", () => {
  const watchdog = createSilenceWatchdog(LIMIT_MS);
  watchdog.seen(0);
  watchdog.seen(25_000);

  assert.equal(watchdog.check(50_000), null);
});

test("an alarm when there are no signals longer than the limit", () => {
  const watchdog = createSilenceWatchdog(LIMIT_MS);
  watchdog.seen(0);

  assert.equal(
    watchdog.check(31_000),
    "no OPC UA signals for 31 s, exiting so that Docker restarts Node-RED",
  );
});
