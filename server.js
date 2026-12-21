/**
 * E-Waste Resurrector - zero-dependency local system dashboard server.
 *
 * Serves a legacy-browser-compatible control panel from ./public and exposes
 * read-only JSON endpoints:
 *   GET /api/stats    - current CPU, memory, disk, uptime, network info
 *   GET /api/history  - recent CPU/memory samples for sparkline bars
 *
 * Designed to run on any machine with Node.js (no npm install required) and to
 * be viewed from old phones/tablets on the same local network.
 */

'use strict';

const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');

const PUBLIC_DIR = path.join(__dirname, 'public');
const MAX_HISTORY = 60;

const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.txt': 'text/plain; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon'
};

let previousCpuTimes = null;
const history = [];

function round(value, decimals) {
    const factor = Math.pow(10, decimals);
    return Math.round(value * factor) / factor;
}

function snapshotCpuTimes() {
    const cpus = os.cpus() || [];
    const totals = [];
    let totalIdle = 0;
    let totalTicks = 0;
    for (let i = 0; i < cpus.length; i++) {
        const t = cpus[i].times || {};
        const idle = t.idle || 0;
        const total = (t.user || 0) + (t.nice || 0) + (t.sys || 0) + idle + (t.irq || 0);
        totals.push({ idle: idle, total: total });
        totalIdle += idle;
        totalTicks += total;
    }
    return { totals: totals, totalIdle: totalIdle, totalTicks: totalTicks };
}

function cpuUsagePct() {
    const current = snapshotCpuTimes();
    let pct = 0;
    if (previousCpuTimes && current.totalTicks > previousCpuTimes.totalTicks) {
        const idleDelta = current.totalIdle - previousCpuTimes.totalIdle;
        const totalDelta = current.totalTicks - previousCpuTimes.totalTicks;
        pct = totalDelta > 0 ? (1 - idleDelta / totalDelta) * 100 : 0;
        if (pct < 0) pct = 0;
        if (pct > 100) pct = 100;
    }
    previousCpuTimes = current;
    return round(pct, 1);
}

function getDisks() {
    if (typeof fs.statfsSync !== 'function') return [];
    let mounts;
    if (process.env.DISK_PATH) {
        mounts = [process.env.DISK_PATH];
    } else if (process.platform === 'win32') {
        mounts = [(process.env.SystemDrive || 'C:') + '\\'];
    } else {
        mounts = ['/'];
    }
    const disks = [];
    for (let i = 0; i < mounts.length; i++) {
        const mount = mounts[i];
        try {
            const st = fs.statfsSync(mount);
            const totalBytes = Number(st.blocks) * Number(st.bsize);
            const freeBytes = Number(st.bavail) * Number(st.bsize);
            const usedBytes = Math.max(0, totalBytes - freeBytes);
            disks.push({
                mount: mount,
                totalGb: round(totalBytes / 1073741824, 1),
                freeGb: round(freeBytes / 1073741824, 1),
                usedGb: round(usedBytes / 1073741824, 1),
                usedPct: totalBytes > 0 ? round((usedBytes / totalBytes) * 100, 1) : 0
            });
        } catch (err) {
            // Disk may be unavailable in containers or restricted environments.
        }
    }
    return disks;
}

function getNetworkUrls(port) {
    const urls = [];
    const ifaces = os.networkInterfaces();
    for (const name in ifaces) {
        if (!Object.prototype.hasOwnProperty.call(ifaces, name)) continue;
        const list = ifaces[name] || [];
        for (let i = 0; i < list.length; i++) {
            const info = list[i];
            if (info && info.family === 'IPv4' && !info.internal) {
                urls.push('http://' + info.address + ':' + port);
            }
        }
    }
    return urls;
}

function getStats(port) {
    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    const usedMem = totalMem - freeMem;
    const cpus = os.cpus() || [];
    const cpuPct = cpuUsagePct();
    const stats = {
        hostname: os.hostname(),
        platform: os.platform(),
        arch: os.arch(),
        release: os.release(),
        node: process.version,
        uptimeSeconds: Math.round(os.uptime()),
        timestamp: Date.now(),
        cpu: {
            model: cpus.length ? cpus[0].model : 'unknown',
            cores: cpus.length,
            usagePct: cpuPct
        },
        memory: {
            totalGb: round(totalMem / 1073741824, 2),
            usedGb: round(usedMem / 1073741824, 2),
            freeGb: round(freeMem / 1073741824, 2),
            usedPct: totalMem > 0 ? round((usedMem / totalMem) * 100, 1) : 0
        },
        // Keep legacy fields for compatibility with earlier clients.
        memoryUsedPct: totalMem > 0 ? Math.round((usedMem / totalMem) * 100) : 0,
        cpus: cpus.length,
        loadAvg: os.loadavg().map(function (v) { return round(v, 2); }),
        disks: getDisks(),
        urls: port ? getNetworkUrls(port) : []
    };
    history.push({
        timestamp: stats.timestamp,
        cpuPct: stats.cpu.usagePct,
        memoryPct: stats.memory.usedPct
    });
    if (history.length > MAX_HISTORY) history.shift();
    return stats;
}

function sendJson(res, statusCode, payload) {
    const body = JSON.stringify(payload);
    res.writeHead(statusCode, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Length': Buffer.byteLength(body),
        'Cache-Control': 'no-store'
    });
    res.end(body);
}

function serveStatic(req, res, pathname) {
    const relative = pathname === '/' ? '/index.html' : pathname;
    const filePath = path.resolve(PUBLIC_DIR, '.' + relative);
    const root = path.resolve(PUBLIC_DIR);
    if (filePath !== root && filePath.indexOf(root + path.sep) !== 0) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Forbidden');
        return;
    }
    fs.stat(filePath, function (err, stat) {
        if (err || !stat.isFile()) {
            res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
            res.end('Not found');
            return;
        }
        const ext = path.extname(filePath).toLowerCase();
        res.writeHead(200, {
            'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
            'Content-Length': stat.size,
            'Cache-Control': 'no-cache'
        });
        fs.createReadStream(filePath).pipe(res);
    });
}

function handler(req, res) {
    let parsed;
    try {
        parsed = new URL(req.url, 'http://localhost');
    } catch (err) {
        res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Bad request');
        return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8', 'Allow': 'GET, HEAD' });
        res.end('Method not allowed');
        return;
    }

    const pathname = decodeURIComponent(parsed.pathname);
    if (pathname === '/api/stats') {
        const port = req.socket && req.socket.localPort ? req.socket.localPort : (Number(process.env.PORT) || 3005);
        sendJson(res, 200, getStats(port));
        return;
    }
    if (pathname === '/api/history') {
        sendJson(res, 200, { samples: history, maxSamples: MAX_HISTORY });
        return;
    }
    if (pathname === '/health') {
        sendJson(res, 200, { status: 'ok', service: 'ewaste-resurrector' });
        return;
    }
    serveStatic(req, res, pathname);
}

function createServer() {
    return http.createServer(handler);
}

function start(port, host, callback) {
    const listenPort = port !== undefined ? port : (Number(process.env.PORT) || 3005);
    const listenHost = host !== undefined ? host : (process.env.HOST || '0.0.0.0');
    const server = createServer();
    server.listen(listenPort, listenHost, function () {
        const actualPort = server.address().port;
        console.log('E-Waste Resurrector running on:');
        console.log('  Local:   http://localhost:' + actualPort);
        const urls = getNetworkUrls(actualPort);
        for (let i = 0; i < urls.length; i++) {
            console.log('  Network: ' + urls[i]);
        }
        console.log('Open a Network URL on an old phone/tablet connected to the same Wi-Fi.');
        if (callback) callback(server);
    });
    return server;
}

if (require.main === module) {
    start();
}

module.exports = {
    handler: handler,
    createServer: createServer,
    start: start,
    getStats: getStats,
    getDisks: getDisks,
    history: history
};
