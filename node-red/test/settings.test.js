const { test } = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const path = require("node:path");

process.env.OPCUA_PASSWORD = "Secret-42";
process.env.GATEWAY_DEVICE = "test-device";
process.env.INFLUX_NODERED_TOKEN = "test-token";
process.env.OPCUA_ENDPOINT = "opc.tcp://test:26543";
process.env.INFLUX_URL = "http://test:8086";

const settings = require("../settings.js");

test("the log handler hides the OPC UA password", () => {
  const hide = settings.logging.redact.handler();
  const entry = { msg: "check username: gateway and password: Secret-42" };

  hide(entry);

  assert.equal(entry.msg, "check username: gateway and password: ***");
});

test("the password is hidden before the console writes the log", () => {
  assert.deepEqual(Object.keys(settings.logging), ["redact", "console"]);
});

test("function nodes get the line protocol module", () => {
  // The flow reads it with global.get("lineProtocol")
  assert.equal(
    settings.functionGlobalContext.lineProtocol,
    require("../lib/to-line-protocol.js"),
  );
});

test("function nodes get the silence watchdog", () => {
  // The flow reads it with global.get("createSilenceWatchdog")
  assert.equal(
    settings.functionGlobalContext.createSilenceWatchdog,
    require("../lib/silence-watchdog.js").createSilenceWatchdog,
  );
});

test("function nodes get performance.now(), not Date.now()", () => {
  // performance.now() counts from the start of the process, Date.now() from 1970
  const difference = Math.abs(
    settings.functionGlobalContext.monotonicNow() - performance.now(),
  );

  assert.ok(difference < 1000);
});

test("function nodes can exit Node-RED with status 1", () => {
  const result = spawnSync(
    process.execPath,
    ["-e", 'require("./settings.js").functionGlobalContext.exitForRestart()'],
    { cwd: path.join(__dirname, ".."), encoding: "utf8" },
  );

  assert.equal(result.status, 1);
  // A missing function also gives status 1, but with an error text
  assert.equal(result.stderr, "");
});

// A new process: this file has already loaded settings.js with all variables
function loadSettings(env) {
  return spawnSync(process.execPath, ["-e", 'require("./settings.js")'], {
    cwd: path.join(__dirname, ".."),
    env,
    encoding: "utf8",
  });
}

function loadSettingsWithout(variable) {
  const env = { ...process.env };
  delete env[variable];
  return loadSettings(env);
}

function loadSettingsWith(variable, value) {
  return loadSettings({ ...process.env, [variable]: value });
}

test("Node-RED does not start without GATEWAY_DEVICE", () => {
  const result = loadSettingsWithout("GATEWAY_DEVICE");

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /GATEWAY_DEVICE/);
});

test("Node-RED does not start without INFLUX_NODERED_TOKEN", () => {
  // Without it every write gets 401, and the data is lost
  const result = loadSettingsWithout("INFLUX_NODERED_TOKEN");

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /INFLUX_NODERED_TOKEN/);
});

test("Node-RED does not start without OPCUA_ENDPOINT", () => {
  const result = loadSettingsWithout("OPCUA_ENDPOINT");

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /OPCUA_ENDPOINT/);
});

test("Node-RED does not start without INFLUX_URL", () => {
  const result = loadSettingsWithout("INFLUX_URL");

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /INFLUX_URL/);
});

test("Node-RED does not start with an INFLUX_URL that is not a URL", () => {
  const result = loadSettingsWith("INFLUX_URL", "influxdb:8086");

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /ERR_INVALID_URL/);
});

test("without UI_HOST the editor is only open on this computer", () => {
  assert.equal(settings.uiHost, "127.0.0.1");
});
