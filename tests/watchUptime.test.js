import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { githubTracker, incidentTitle, monitorAvailability } from '../scripts/watch-uptime.mjs';

test('el sondeo requiere HTTP 200 con estado JSON superior ok y recupera tras un fallo transitorio', async t => {
  const samples = [];
  const server = createServer((_req, res) => {
    const [status, body] = samples.shift();
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(body);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); });
  const events = [];
  let open;
  const tracker = {
    findOpen: async () => open,
    open: async status => { events.push(['abierto', status]); open = 31; },
    close: async issue => { events.push(['cerrado', issue]); open = null; }
  };
  const check = () => monitorAvailability('http://127.0.0.1:' + server.address().port, tracker, { retryMs: 0, log() {} });
  samples.push([200, '{"subservice":{"status":"ok"}}'], [503, '{"status":"ok"}'], [200, 'texto con "status":"ok"']);
  assert.equal(await check(), false);
  assert.deepEqual(events, [['abierto', 200]]);
  samples.push([503, '{}'], [200, '{ "status" : "ok" }']);
  assert.equal(await check(), true);
  assert.deepEqual(events, [['abierto', 200], ['cerrado', 31]]);
  assert.deepEqual(samples, []);
});

test('una prueba manual tiene su propio incidente estable y ambas transiciones mencionan al responsable', async () => {
  const main = incidentTitle();
  const trial = incidentTitle('https://ladera.example/api/health');
  assert.equal(main, 'La plataforma no responde');
  assert.notEqual(trial, main);
  assert.equal(trial, incidentTitle('https://LADERA.example/api/health'));
  assert.notEqual(trial, incidentTitle('https://otra.example/api/health'));
  const calls = [];
  const execute = async (command, args) => {
    assert.equal(command, 'gh');
    calls.push(args);
    return { stdout: args[1] === 'list' ? JSON.stringify([{ number: 7, title: main }, { number: 23, title: trial }]) : '' };
  };
  const tracker = githubTracker({ GITHUB_REPOSITORY: 'ejemplo/ladera', UPTIME_NOTIFY: 'equipo/guardia' }, trial, execute);
  assert.equal(await tracker.findOpen(), 23);
  await tracker.open(503);
  await tracker.close(23);
  for (const args of calls) assert.deepEqual(args.slice(-2), ['--repo', 'ejemplo/ladera']);
  assert.equal(calls[1][calls[1].indexOf('--title') + 1], trial);
  assert.match(calls[1][calls[1].indexOf('--body') + 1], /@equipo\/guardia.*503/);
  assert.deepEqual(calls[2].slice(0, 3), ['issue', 'close', '23']);
  assert.match(calls[2][calls[2].indexOf('--comment') + 1], /@equipo\/guardia.*volvió/);
});
