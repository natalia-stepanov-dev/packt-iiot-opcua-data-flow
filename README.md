# packt-iiot-opcua-data-flow

[![CI](https://github.com/natalia-stepanov-dev/packt-iiot-opcua-data-flow/actions/workflows/ci.yml/badge.svg)](https://github.com/natalia-stepanov-dev/packt-iiot-opcua-data-flow/actions/workflows/ci.yml)

An OPC UA server that publishes health data of the machine it runs on
(CPU load and temperature, memory, disk, uptime), and a Node-RED edge
that reads this data and writes it to InfluxDB.

Built during the Coursera specialization
[Hands-On Industrial Internet of Things](https://www.coursera.org/specializations/packt-hands-on-industrial-internet-of-things)
by Packt, starting from the course 1 exercise. What changed and why:
[docs/changes-from-course.md](docs/changes-from-course.md).

Status: the server, the edge and InfluxDB work. Dashboards: not done yet.

## Architecture

```mermaid
flowchart LR
    host["This computer<br/>CPU, memory, disk"] --> server["opcua-server"]
    server -- "OPC UA<br/>SignAndEncrypt, user/password" --> nodered["node-red"]
    nodered -- "HTTP, line protocol<br/>write-only token" --> db[("InfluxDB")]
    nodered -- "MQTT, line protocol" --> mqtt["Mosquitto"]
    mqtt -.-> telegraf["Telegraf<br/>planned"] -.-> db
    db -.-> grafana["Grafana<br/>planned"]
```

- `opcua-server/` - OPC UA server (Node.js, node-opcua)
- `node-red/` - Node-RED edge: settings, flow, tests
- `mosquitto/` - MQTT broker config
- `compose.yaml` - InfluxDB, the OPC UA server, Node-RED and Mosquitto
  (Docker Compose)

## Requirements

- Linux (tested on Debian 12)
- For tests and development: Node.js 22.13 or newer (the project uses 24,
  see `.nvmrc`)
- Docker with the Compose plugin (tested with Docker 29.9.3 and
  Compose 5.7.1)
- For CPU temperature: a hardware sensor (`coretemp`, `k10temp` or
  `cpu_thermal`). Without a sensor the value has the status
  `BadOutOfService`.

## Installation and start

```bash
git clone https://github.com/natalia-stepanov-dev/packt-iiot-opcua-data-flow.git
cd packt-iiot-opcua-data-flow
cp .env.example .env
```

In `.env`, set the passwords, the admin token and the device name. Random
values are fine: `openssl rand -hex 32`. Then start InfluxDB, the OPC UA
server and Node-RED:

```bash
docker compose up -d
```

The first start creates the InfluxDB user `admin`, the organization `iiot`
and the bucket `gateway`.

Node-RED needs its own token that can only write to `gateway`. Until you
create it, Node-RED logs write errors (401). Find the bucket ID and create
the token:

```bash
docker compose exec influxdb influx bucket list --name gateway
docker compose exec influxdb influx auth create --org iiot \
  --write-bucket <bucket ID> --description node-red-write
```

InfluxDB shows the token only once. Put it into `.env` as
`INFLUX_NODERED_TOKEN` and run `docker compose up -d` again: Compose
starts Node-RED again with the new token.

All services are only reachable from this computer:

- Node-RED editor: http://127.0.0.1:1880. Deploy writes `node-red/flows.json`
  in the repository.
- InfluxDB: http://127.0.0.1:8086. To see the data, open Data Explorer:
  bucket `gateway`, field `value`.
- OPC UA server: opc.tcp://127.0.0.1:26543
- MQTT broker: mqtt://127.0.0.1:1883, no password yet. One topic per
  signal: `sensors/<GATEWAY_DEVICE>/<OPC UA name, "." → "/", lower case>`,
  for example `sensors/laptop/gateway/cpu/usage`. To see all messages:
  `docker compose exec mosquitto mosquitto_sub -t 'sensors/#' -v`

### Without Docker (for development)

Stop the container first: it uses the same port.

OPC UA server:

```bash
docker compose stop opcua-server
cd opcua-server
npm ci
OPCUA_USER=gateway OPCUA_PASSWORD='<your password>' npm run dev
```

Node-RED (in the repository folder):

```bash
nvm install   # only if you use nvm; installs the version from .nvmrc if needed
docker compose stop node-red
cd node-red
npm ci
INFLUX_NODERED_TOKEN="$(sed -n 's/^INFLUX_NODERED_TOKEN=//p' ../.env)" \
  OPCUA_USER="$(sed -n 's/^OPCUA_USER=//p' ../.env)" \
  OPCUA_PASSWORD="$(sed -n 's/^OPCUA_PASSWORD=//p' ../.env)" \
  OPCUA_ENDPOINT=opc.tcp://localhost:26543 \
  INFLUX_URL=http://127.0.0.1:8086 \
  GATEWAY_DEVICE=laptop npx node-red -u .
```

The command takes only these values from `.env`, so Node-RED does not get
the admin token.

## Configuration

| Variable               | Used by          | Default   | Description                                 |
| ---------------------- | ---------------- | --------- | ------------------------------------------- |
| `OPCUA_USER`           | server, Node-RED | required  | OPC UA user name                            |
| `OPCUA_PASSWORD`       | server, Node-RED | required  | OPC UA password                             |
| `GATEWAY_DEVICE`       | Node-RED         | required  | Device name in the data: A-Z a-z 0-9 \_ . - |
| `INFLUX_NODERED_TOKEN` | Node-RED         | required  | InfluxDB token, can only write to `gateway` |
| `OPCUA_ENDPOINT`       | Node-RED         | required  | OPC UA server address                       |
| `INFLUX_URL`           | Node-RED         | required  | InfluxDB address without a path             |
| `UI_HOST`              | Node-RED         | 127.0.0.1 | Address where the editor listens            |
| `OPCUA_PORT`           | server           | 26543     | OPC UA port                                 |
| `LOG_LEVEL`            | server           | info      | Log level                                   |

Without a required value, the service stops at start. Node-RED also
stops if `GATEWAY_DEVICE` has other characters or `INFLUX_URL` is not
a URL.

In Docker, Compose sets `OPCUA_ENDPOINT`, `INFLUX_URL` and `UI_HOST` for
Node-RED. `OPCUA_PORT` and `LOG_LEVEL` work only without Docker.
InfluxDB settings: see `.env.example`.

## Data

Namespace URI: `urn:iiot-edge-gateway`. Find the namespace index by this
URI in `NamespaceArray` (`ns=0;i=2255`). Do not use a fixed index.

| NodeId (`s=...`)          | Type              | Unit |
| ------------------------- | ----------------- | ---- |
| `Gateway.Cpu.Usage`       | AnalogItem, 0-100 | %    |
| `Gateway.Cpu.Temperature` | AnalogItem, 0-125 | °C   |
| `Gateway.Memory.Usage`    | AnalogItem, 0-100 | %    |
| `Gateway.Disk.Usage`      | AnalogItem, 0-100 | %    |
| `Gateway.Uptime`          | AnalogUnitType    | s    |

All nodes are read-only. Disk usage is measured for `/`. In Docker,
this is the partition with the Docker data.

Security mode: `SignAndEncrypt`. Security policies: `Basic256Sha256`,
`Aes128_Sha256_RsaOaep`, `Aes256_Sha256_RsaPss`. The server also lists an
endpoint with `None`, but only to show its addresses. A session with
`None` is not possible.

## Tests

```bash
(cd opcua-server && npm test)
(cd node-red && npm test)
```

The server tests use port 26544, so they can run next to the running
server. Without a sensor, the temperature test is skipped.

CI (`.github/workflows/ci.yml`) runs the tests, lint and the format
check (server). It also runs `npm audit`, but a finding does not fail
the build: Node-RED pins its dependencies, so a fix often waits for a
Node-RED release. Dependabot alerts report new findings.

## Known limitations

- Certificates are not checked: the server accepts every client, and
  Node-RED accepts every server. The connection is encrypted and needs
  a password.
- The Node-RED editor has no password. Keep port 1880 on `127.0.0.1`.
- node-red-contrib-opcua logs the OPC UA password when a connection
  fails. `node-red/settings.js` replaces it with `***`.
- Some dependencies have known vulnerabilities. `node-red/package.json`
  replaces them (`overrides`): node-opcua 2.187.18 (the plugin uses an
  old one) and ws 7.5.14 (Node-RED pins 7.5.13). Check them after every
  update.
- Node-RED pins tar 7.5.22 and has its own npm, both with known
  vulnerabilities. Node-RED uses them only to install or upload nodes,
  and `node-red/settings.js` turns this off (`POST /nodes` returns 404).
- No buffer: if InfluxDB is down, points are lost. The flow logs how
  many writes failed, the write node logs an error for every point.
  After a timeout (120 s), InfluxDB can still write the point. See
  [docs/outage-tests.md](docs/outage-tests.md).
- After a 15 min suspend, the OPC UA client stayed stuck 2 times in 4.
  After 30 s without data, the flow exits Node-RED and Docker starts it
  again. Without Docker, start it by hand.
- The server dev command keeps the OPC UA password in the shell history.
- Tested only on Linux. Docker on macOS and Windows runs in a virtual
  machine, so the server shows the values of that machine.

## Next steps

- First start without manual steps: an init script creates the tokens
  for Node-RED and Telegraf
- A buffer between the edge and InfluxDB: MQTT and Telegraf
- Grafana dashboards and alerts

## License

- `opcua-server/` is based on the course code: MIT License, Etienne
  Rossignon (`opcua-server/LICENSE`).
- All other code: MIT License, Natalia Stepanov (`LICENSE`).
