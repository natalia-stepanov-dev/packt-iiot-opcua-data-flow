// Safe in line protocol tags and in MQTT topics without escaping
const SAFE_NAME = /^[A-Za-z0-9_.-]+$/;

// settings.js calls it at start, toLineProtocol for every message
function checkDevice(device) {
  // test() turns undefined into the text "undefined", and that would pass
  if (typeof device !== "string" || !SAFE_NAME.test(device)) {
    throw new Error(
      `GATEWAY_DEVICE "${device}" may only use A-Z a-z 0-9 _ . -`,
    );
  }
}

// Turns one message of the OPC UA client node into InfluxDB line protocol
function toLineProtocol(msg, { device }) {
  checkDevice(device);

  // The topic is "ns=<index>;s=<id>". The tag keeps the id as it is in OPC UA
  const signal = msg.topic.split(";s=")[1];
  const status = msg.statusCode.value;
  // The time can be a Date or a number. new Date() accepts both
  const time = new Date(msg.sourceTimestamp).getTime();

  // A wrong time would put the point at the wrong place in the history
  if (Number.isNaN(time)) {
    throw new Error(`no valid source time for ${msg.topic}`);
  }

  // The two highest bits are the severity: 00 is Good, also with info bits set
  const isGood = status >>> 30 === 0;
  // A Bad value is often a placeholder like 0. The status alone shows the gap
  const fields = isGood
    ? `value=${msg.payload},status=${status}i`
    : `status=${status}i`;

  return `gateway,device=${device},signal=${signal} ${fields} ${time}`;
}

// One topic per signal, so a subscriber can take one signal or a group (+, #)
function toMqttTopic(msg, { device }) {
  const signal = msg.topic.split(";s=")[1];
  // A / in the name would add levels, + and # would make the topic invalid
  if (!SAFE_NAME.test(signal)) {
    throw new Error(`signal "${signal}" may only use A-Z a-z 0-9 _ . -`);
  }
  // Topics are case-sensitive. Lower case gives fewer typos when people type them
  const path = signal.replaceAll(".", "/").toLowerCase();
  return `sensors/${device}/${path}`;
}

// precision=ms must match the time that toLineProtocol writes
function influxWriteUrl(baseUrl) {
  const url = new URL("/api/v2/write", baseUrl);
  url.search = "org=iiot&bucket=gateway&precision=ms";
  return url.href;
}

// The topic is "ns=<index>;s=<id>". The flow keeps the index as a number
function namespaceIndexOf(topic) {
  return Number(topic.split(";")[0].replace("ns=", ""));
}

// Counts messages from old subscriptions after the namespace index changed
// Only the first one is logged, so a short tail does not flood the log
function createStaleCounter() {
  let dropped = 0;
  let droppedIndex;

  return {
    drop(oldIndex, currentIndex) {
      dropped += 1;
      droppedIndex = oldIndex;
      if (dropped > 1) {
        return null;
      }
      return `dropping messages from old namespace index ${oldIndex}, current index ${currentIndex}`;
    },
    accept() {
      if (dropped === 0) {
        return null;
      }
      const summary = `dropped ${dropped} messages from old namespace index ${droppedIndex}`;
      // Without it, the next change would give no warning
      dropped = 0;
      return summary;
    },
  };
}

// A long outage must not flood the log, but we must know how many points we lost
function createWriteFailureCounter() {
  let failed = 0;

  return {
    fail(statusCode, body) {
      failed += 1;
      if (failed > 1) {
        return null;
      }
      return `InfluxDB write failed: ${statusCode} ${body}`;
    },
    ok() {
      if (failed === 0) {
        return null;
      }
      // Not "points lost": after a timeout InfluxDB can still write the point (02.12.2026)
      const summary = `InfluxDB writes work again, ${failed} writes failed`;
      // Without it, the next failure would give no error
      failed = 0;
      return summary;
    },
  };
}

module.exports = {
  checkDevice,
  toLineProtocol,
  toMqttTopic,
  influxWriteUrl,
  namespaceIndexOf,
  createStaleCounter,
  createWriteFailureCounter,
};
