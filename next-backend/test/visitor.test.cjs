// The visitor counter works from our own records only.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const https = require('node:https');
const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');

let mongo, server, base, Visitor;
before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri('visitors'));
  process.env.RESEND_API_KEY = 're_test_placeholder';
  const app = require('../app');
  Visitor = require('../models/Visitor');
  server = await new Promise(resolve => { const instance = app.listen(0, '127.0.0.1', () => resolve(instance)); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => { await new Promise(resolve => server.close(resolve)); await mongoose.disconnect(); await mongo.stop(); });

test('counts each visitor once a day without contacting any other service', async t => {
  const outside = [];
  const realFetch = globalThis.fetch;
  t.mock.method(globalThis, 'fetch', (url, options) => { if (!String(url).startsWith(base)) outside.push(String(url)); return realFetch(url, options); });
  for (const module of [http, https]) for (const name of ['request', 'get']) t.mock.method(module, name, options => { outside.push(options?.host || String(options)); throw new Error('blocked'); });
  const visit = async (ip, id) => (await (await fetch(`${base}/api/visitors/count${id ? `?vid=${id}` : ''}`, { headers: { 'x-forwarded-for': ip, 'user-agent': 'Test browser' } })).json()).totalVisitors;
  assert.equal(await visit('203.0.113.10', 'visitor-a'), 1);
  assert.equal(await visit('203.0.113.11', 'visitor-a'), 1, 'same browser, new address');
  assert.equal(await visit('203.0.113.10', 'visitor-b'), 2);
  assert.equal(await visit('203.0.113.12'), 3, 'no id: address and browser');
  assert.equal(await visit('203.0.113.12'), 3);
  assert.deepEqual(outside, []);
  const [day] = await Visitor.find().lean();
  assert.ok(day.visitors.every(visitor => !('city' in visitor) && !('region' in visitor)));
});
test('earlier days recorded with a city still count', async () => {
  await Visitor.collection.insertOne({ date: '2026-01-01', count: 5, visitors: [{ visitorId: 'old', ip: '203.0.113.9', city: 'Delhi', region: 'Delhi' }] });
  assert.equal((await (await fetch(`${base}/api/visitors/count?vid=visitor-a`)).json()).totalVisitors, 8);
});
const today = () => new Date().toISOString().split('T')[0];
const arrive = async (ip, vid) => {
  const response = await fetch(`${base}/api/visitors/count${vid ? `?vid=${vid}` : ''}`, { headers: { 'x-forwarded-for': ip, 'user-agent': 'Test browser' } });
  return { status: response.status, total: (await response.json()).totalVisitors };
};
test('two people arriving together as the first visitors of the day are both counted', async () => {
  for (let round = 0; round < 10; round++) {
    await Visitor.deleteMany({});
    const answers = await Promise.all([arrive(`198.51.100.${round}`, `first-${round}`), arrive(`198.51.100.${100 + round}`, `second-${round}`)]);
    assert.deepEqual(answers.map(answer => answer.status), [200, 200]);
    assert.equal(Math.max(...answers.map(answer => answer.total)), 2);
    const days = await Visitor.find().lean();
    assert.deepEqual(days.map(day => [day.date, day.count, day.visitors.length]), [[today(), 2, 2]]);
  }
});
test('later visitors arriving together are all counted, and one visitor only once', async () => {
  await Visitor.deleteMany({});
  await arrive('198.51.100.200', 'opener');
  await Promise.all(Array.from({ length: 8 }, (_, index) => arrive(`198.51.100.${210 + index}`, `guest-${index}`)));
  await Promise.all([1, 2, 3].map(() => arrive('198.51.100.230', 'same-person')));
  await Promise.all([1, 2, 3].map(() => arrive('198.51.100.231')));
  const [day] = await Visitor.find().lean();
  assert.deepEqual([day.count, day.visitors.length], [11, 11]);
});
test('a malformed visitor id is ignored, not used as a query', async () => {
  await Visitor.deleteMany({});
  assert.equal((await arrive('198.51.100.240', 'real')).total, 1);
  const response = await fetch(`${base}/api/visitors/count?vid[$ne]=x`, { headers: { 'x-forwarded-for': '198.51.100.241', 'user-agent': 'Test browser' } });
  assert.equal((await response.json()).totalVisitors, 2);
});
