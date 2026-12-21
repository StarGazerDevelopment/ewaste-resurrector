'use strict';

const test = require('node:test');
const assert = require('node:assert');
const http = require('http');
const serverModule = require('./server.js');

function request(port, path) {
    return new Promise(function (resolve, reject) {
        const req = http.get({ host: '127.0.0.1', port: port, path: path }, function (res) {
            let data = '';
            res.on('data', function (chunk) { data += chunk; });
            res.on('end', function () { resolve({ status: res.statusCode, headers: res.headers, body: data }); });
        });
        req.on('error', reject);
    });
}

test('E-Waste Resurrector API and dashboard', async function () {
    const server = serverModule.createServer();
    await new Promise(function (resolve) { server.listen(0, '127.0.0.1', resolve); });
    const port = server.address().port;

    try {
        const health = await request(port, '/health');
        assert.strictEqual(health.status, 200);
        assert.strictEqual(JSON.parse(health.body).status, 'ok');

        const statsRes = await request(port, '/api/stats');
        assert.strictEqual(statsRes.status, 200);
        const stats = JSON.parse(statsRes.body);
        assert.ok(stats.hostname);
        assert.strictEqual(typeof stats.memoryUsedPct, 'number');
        assert.ok(stats.memory.totalGb > 0);
        assert.ok(stats.cpu.cores > 0);
        assert.strictEqual(typeof stats.cpu.usagePct, 'number');
        assert.ok(stats.uptimeSeconds >= 0);

        const second = JSON.parse((await request(port, '/api/stats')).body);
        assert.strictEqual(typeof second.cpu.usagePct, 'number');
        assert.ok(second.cpu.usagePct >= 0 && second.cpu.usagePct <= 100);

        const history = JSON.parse((await request(port, '/api/history')).body);
        assert.ok(Array.isArray(history.samples));
        assert.ok(history.samples.length >= 2);

        const page = await request(port, '/');
        assert.strictEqual(page.status, 200);
        assert.ok(page.body.indexOf('E-Waste Resurrector') !== -1);
        assert.ok(page.body.indexOf('XMLHttpRequest') !== -1);
        // Legacy-friendly: no fetch/Promise/arrow syntax in client script.
        assert.ok(page.body.indexOf('fetch(') === -1);
        assert.ok(page.body.indexOf('=>') === -1);

        const missing = await request(port, '/does-not-exist');
        assert.strictEqual(missing.status, 404);
    } finally {
        await new Promise(function (resolve) { server.close(resolve); });
    }
});
