# E-Waste Resurrector

Turn an old phone, tablet, or laptop into a useful live system dashboard on
your local network.

Many perfectly usable older devices get discarded simply because modern apps
are too heavy for them. This project gives them a job: a lightweight,
read-only web dashboard served by any machine running Node.js. No accounts, no
cloud, no external scripts, and no npm dependencies.

## Features

- **Zero dependencies** — uses only Node.js built-ins (`http`, `os`, `fs`).
- **Legacy-browser friendly** — the page uses ES5 JavaScript, `XMLHttpRequest`,
  tables, and simple CSS instead of modern frameworks, so it works on much
  older mobile browsers.
- **Live system metrics** — CPU usage, memory usage, disk usage, uptime, host
  info, and LAN URLs to open on the old device.
- **CPU/memory history bars** — recent samples shown as a lightweight sparkline.
- **Read-only by design** — exposes no shell commands and no write operations.
- **Local network only** — data never leaves your LAN; binds `0.0.0.0` by
  default only so old devices can connect. Set `HOST=127.0.0.1` to restrict.

## Requirements

- Node.js 16 or newer (uses built-in `http`, `os`; disk stats require Node 18+
  with `fs.statfsSync`, and degrade gracefully when unavailable).
- Any old device with a browser on the same Wi-Fi/LAN.

## Run

```bash
node server.js
```

Or:

```bash
npm start
```

The server prints local and network URLs:

```
E-Waste Resurrector running on:
  Local:   http://localhost:3005
  Network: http://192.168.1.42:3005
```

Open a Network URL in the old device's browser. Use that device as a desk
dashboard, server monitor, or always-on status screen.

### Configuration

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3005` | HTTP port |
| `HOST` | `0.0.0.0` | Bind address (`127.0.0.1` for local only) |
| `DISK_PATH` | `/` or `C:\` | Disk mount to report |

## API

- `GET /api/stats` — current host, CPU, memory, disk, uptime, and LAN URLs.
- `GET /api/history` — recent CPU/memory samples (ring buffer of 60).
- `GET /health` — `{"status":"ok"}`.
- `GET /` — dashboard page.

## Test

```bash
node --test test.js
```

The tests start the server on an ephemeral port and verify health, live stats,
history, dashboard legacy compatibility, and 404 handling.

## Security

This is a read-only local-network dashboard without authentication. Do not
expose it to the public internet; if you do not want other devices on your LAN
to view host metrics, run with `HOST=127.0.0.1`.

## License

MIT
