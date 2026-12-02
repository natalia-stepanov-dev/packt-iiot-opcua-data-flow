# packt-iiot-opcua-data-flow

[![CI](https://github.com/natalia-stepanov-dev/packt-iiot-opcua-data-flow/actions/workflows/ci.yml/badge.svg)](https://github.com/natalia-stepanov-dev/packt-iiot-opcua-data-flow/actions/workflows/ci.yml)

An OPC UA server that publishes health data of the machine it runs on
(CPU load and temperature, memory, disk, uptime), and a Node-RED edge
that reads this data and writes it to InfluxDB.

I am building it during the Coursera specialization
[Hands-On Industrial Internet of Things](https://www.coursera.org/specializations/packt-hands-on-industrial-internet-of-things)
by Packt. The exercise of course 1 (Foundations of Industrial IoT) was the
starting point. What I changed and why is in
[docs/changes-from-course.md](docs/changes-from-course.md).

Status: the server, the edge and InfluxDB work. The edge writes all
values to InfluxDB. Dashboards are not done yet.

## Architecture

```mermaid
flowchart LR
    host["This computer<br/>CPU, memory, disk"] --> server["opcua-server"]
    server -- "OPC UA<br/>SignAndEncrypt, user/password" --> nodered["node-red"]
    nodered -- "HTTP, line protocol<br/>write-only token" --> db[("InfluxDB")]
    db -.-> grafana["Grafana<br/>planned"]
```

- `opcua-server/` - OPC UA server (Node.js, node-opcua)
- `node-red/` - Node-RED edge: settings, flow, tests
- `compose.yaml` - InfluxDB, the OPC UA server and Node-RED (Docker Compose)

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

The server stops with an error if the user name or password is missing.
Node-RED stops with an error if `GATEWAY_DEVICE` is missing or uses other
characters, if `INFLUX_NODERED_TOKEN`, `OPCUA_ENDPOINT` or `INFLUX_URL` is
missing, or if `INFLUX_URL` is not a URL.

InfluxDB reads its settings from `.env`, see `.env.example`. Docker
Compose passes only `OPCUA_USER` and `OPCUA_PASSWORD` to the server;
`OPCUA_PORT` and `LOG_LEVEL` work only without Docker.

For Node-RED, Compose sets `OPCUA_ENDPOINT`, `INFLUX_URL` and `UI_HOST`
itself; the other values come from `.env`.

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

The server tests start their own server on port 26544. They can run
while the server on port 26543 is running. The temperature test is
skipped on machines without a sensor.

GitHub Actions runs these tests on every push to `main` and on pull
requests, together with lint, the format check (server only) and the
vulnerability check `npm run audit:check`. See `.github/workflows/ci.yml`.

## Known limitations

- The server accepts every client certificate. The connection is
  encrypted and needs a password, but the client is not checked.
- Node-RED accepts every server certificate. The connection is
  encrypted, but the server is not checked.
- The Node-RED editor has no password. It is only reachable on
  `127.0.0.1`. Do not make port 1880 reachable from a network.
- node-red-contrib-opcua writes the OPC UA password to the log when a
  connection fails. `node-red/settings.js` replaces the password with
  `***` in the Node-RED log.
- node-red-contrib-opcua 0.2.355 uses an old node-opcua version with known
  vulnerabilities. `node-red/package.json` replaces it with 2.187.18
  (`overrides`). Check this after every update of the plugin.
- Node-RED 5.0.10 includes its own npm with moderate vulnerabilities
  (glob, minimatch). overrides cannot replace them. For Node-RED, the
  vulnerability check ignores only moderate issues inside this npm
  (`node-red/scripts/audit-check.js`). Node-RED uses this npm to install
  nodes and modules from the editor; `node-red/settings.js` turns this off.
- The development command for the server keeps the OPC UA password in
  the shell history.
- Node-RED writes to InfluxDB directly and has no buffer. If InfluxDB
  cannot be reached, the points are lost. The flow logs the first error
  and, when writing works again, how many points were not written. The
  http request node itself also logs an error for every point.
- After a 15 min suspend of the computer, the OPC UA client of the
  plugin stayed stuck 2 times in 4: no data and no reconnect. After
  30 s without signals the flow exits Node-RED, and Docker starts it
  again. Without Docker, Node-RED stops and must be started by hand.
- Tested only on Linux. On macOS and Windows, Docker runs containers in
  a virtual machine, so the server would show the values of that
  machine.

## Next steps

- First start without manual steps: an init script creates the tokens
  for Node-RED and Telegraf
- A buffer between the edge and InfluxDB: MQTT and Telegraf
- Grafana dashboards and alerts

## License

- `opcua-server/` is based on the course code: MIT License, Etienne
  Rossignon (`opcua-server/LICENSE`).
- All other code: MIT License, Natalia Stepanov (`LICENSE`).
