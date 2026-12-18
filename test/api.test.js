'use strict';

const { before, after, test } = require('node:test');
const assert = require('node:assert/strict');

for (const name of ['SQL_SERVER', 'SQL_USER', 'SQL_PASSWORD']) {
  process.env[name] = '';
}
process.env.SQL_LINKED_SERVER = '';

const app = require('../server');
const { closePool, getLinkedServerIdentifier } = require('../config/database');
let server;
let baseUrl;

before(async () => {
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await closePool();
});

test('health reports API health independently from database configuration', async () => {
  const response = await fetch(`${baseUrl}/api/health`);
  const payload = await response.json();

  assert.equal(response.status, 200);
  assert.equal(payload.success, true);
  assert.equal(payload.data.status, 'healthy');
  assert.equal(payload.data.databaseConfigured, false);
});

test('status explicitly identifies unconfigured database targets', async () => {
  const response = await fetch(`${baseUrl}/api/status`);
  const payload = await response.json();

  assert.equal(response.status, 200);
  assert.equal(payload.success, true);
  assert.equal(payload.data.application, 'healthy');
  assert.equal(payload.data.databases, 'unconfigured');
  assert.deepEqual(payload.data.targets.map((target) => target.status), ['unconfigured', 'unconfigured']);
});

test('linked server defaults to VM_SQL_TEST and rejects invalid identifiers', () => {
  assert.equal(getLinkedServerIdentifier(), '[VM_SQL_TEST]');
  for (const name of ['VM_SQL_TEST]; DROP TABLE Employees;--', 'invalid-name', `a${'b'.repeat(128)}`]) {
    process.env.SQL_LINKED_SERVER = name;
    assert.throws(getLinkedServerIdentifier, { code: 'DB_LINKED_SERVER_INVALID' });
  }
  process.env.SQL_LINKED_SERVER = '';
});

test('invalid linked-server configuration is rejected before SQL access', async () => {
  const original = process.env.SQL_LINKED_SERVER;
  process.env.SQL_LINKED_SERVER = 'VM_SQL_TEST]; DROP TABLE Employees;--';
  try {
    for (const route of ['/api/vm', '/api/employees']) {
      const response = await fetch(`${baseUrl}${route}`);
      const payload = await response.json();
      assert.equal(response.status, 503);
      assert.equal(payload.success, false);
      assert.equal(payload.error.code, 'DATABASE_CONFIGURATION_INVALID');
      assert.equal(payload.error.message, 'Linked server configuration is invalid.');
    }

    const statusResponse = await fetch(`${baseUrl}/api/status`);
    const statusPayload = await statusResponse.json();
    assert.equal(statusPayload.data.targets[1].status, 'unconfigured');
    assert.equal(statusPayload.data.targets[1].responseTimeMs, null);
  } finally {
    process.env.SQL_LINKED_SERVER = original;
  }
});

test('employee endpoint reports unavailable rather than fabricating data', async () => {
  const response = await fetch(`${baseUrl}/api/employees`);
  const payload = await response.json();

  assert.equal(response.status, 503);
  assert.equal(payload.success, false);
  assert.equal(payload.error.code, 'DATABASE_NOT_CONFIGURED');
  assert.equal(payload.data, undefined);
});

test('individual database checks return safe failures with measured durations when unconfigured', async () => {
  for (const route of ['/api/cloud', '/api/vm']) {
    const response = await fetch(`${baseUrl}${route}`);
    const payload = await response.json();

    assert.equal(response.status, 503);
    assert.equal(payload.success, false);
    assert.equal(payload.error.code, 'DATABASE_NOT_CONFIGURED');
    assert.equal(typeof payload.durationMs, 'number');
    assert.equal(payload.error.message.includes('password'), false);
  }
});

test('Express serves the dashboard', async () => {
  const response = await fetch(baseUrl);
  const html = await response.text();

  assert.equal(response.status, 200);
  assert.match(html, /Connectivity Monitor/);
  assert.match(html, /test-cloud-button/);
  assert.match(html, /test-vm-button/);
  assert.match(html, /test-both-button/);
  assert.match(html, /auto-check-toggle/);
  assert.match(html, /theme-button/);
  assert.match(html, /request-log-body/);
});
