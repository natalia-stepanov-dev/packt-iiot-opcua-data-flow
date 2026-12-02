# Outage tests

How many points the edge loses when InfluxDB fails. These tests have no
buffer. They will run again with MQTT and Telegraf.

## Method

Normal flow: 3.4–3.7 points/s (5 signals, only changes). Three counts:

- the `check write` summary in the Node-RED log
- errors of the write node: `docker compose logs node-red | grep -c "write to InfluxDB"`
- points in InfluxDB per 10 s: [`scripts/points-per-10s.flux`](../scripts/points-per-10s.flux)

```bash
docker compose exec influxdb influx query "$(cat scripts/points-per-10s.flux)"
```

## Results without a buffer

02.12.2026, commit `5d3bd85`.

| Test                            | Outage | Failed writes | Points lost   |
| ------------------------------- | ------ | ------------- | ------------- |
| `docker compose stop influxdb`  | 123 s  | 442           | 442           |
| `docker compose pause influxdb` | 180 s  | 214           | none (no gap) |

- stop: a write fails at once (`ECONNREFUSED`). All three counts match.
- pause: a write waits 120 s and fails (`ETIMEDOUT`), but InfluxDB writes
  the point after the pause. Node-RED memory: 155 → 165 MiB.
- pause is not a real hang. A real hang can behave differently.
