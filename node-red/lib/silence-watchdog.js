// After a suspend the OPC UA client can stay stuck, a new process helps (01.12.2026)
function createSilenceWatchdog(limitMs) {
  let lastSeen;

  return {
    seen(now) {
      lastSeen = now;
    },
    check(now) {
      // Not armed before the first signal: no restart loop when the server is down
      if (lastSeen === undefined) {
        return null;
      }
      const silenceMs = now - lastSeen;
      if (silenceMs <= limitMs) {
        return null;
      }
      return `no OPC UA signals for ${Math.round(silenceMs / 1000)} s, exiting so that Docker restarts Node-RED`;
    },
  };
}

module.exports = { createSilenceWatchdog };
