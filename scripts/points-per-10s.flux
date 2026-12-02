// Independent check for outage tests (A0, A6): does not trust Node-RED counters
from(bucket: "gateway")
  |> range(start: -15m)
  // Every point has status, a Bad point has no value
  |> filter(fn: (r) => r._measurement == "gateway" and r._field == "status")
  |> group()
  // Empty windows give 0, so the gap is visible
  |> aggregateWindow(every: 10s, fn: count, createEmpty: true)
  |> keep(columns: ["_time", "_value"])
