// Admin-only routes must reject anonymous and non-admin requests before any
// handler, upload or database work runs. In-memory: no MongoDB connection.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
process.env.JWT_SECRET = 'local-contract-test-only';
process.env.RESEND_API_KEY = 're_test_placeholder';
const app = require('../app');
const User = require('../models/user');
const jwt = require('jsonwebtoken');

let server, base;
before(async () => {
  server = await new Promise(resolve => { const instance = app.listen(0, '127.0.0.1', () => resolve(instance)); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => new Promise(resolve => server.close(resolve)));

const id = '64b000000000000000000001';
const adminOnly = [
  ['GET', '/api/leads'], ['PATCH', `/api/leads/${id}/status`],
  ['GET', '/api/admin/stats'],
  ['POST', '/api/products/upload'], ['POST', '/api/products/upload-multi'], ['POST', '/api/products/create'],
  ['PUT', `/api/products/update/${id}`], ['DELETE', `/api/products/delete/${id}`],
  ['POST', '/api/categories/upload'], ['POST', '/api/categories/create'],
  ['PUT', `/api/categories/update/${id}`], ['DELETE', `/api/categories/delete/${id}`],
  ['POST', '/api/subcategories/upload'], ['POST', '/api/subcategories/create'],
  ['PUT', `/api/subcategories/update/${id}`], ['DELETE', `/api/subcategories/delete/${id}`],
  ['POST', '/api/slides/upload'], ['POST', '/api/slides/post-all'],
  ['PUT', `/api/slides/update/${id}`], ['DELETE', `/api/slides/delete/${id}`],
  ['POST', '/api/blogs/post-blogs'], ['POST', '/api/blogs'],
  ['PUT', `/api/blogs/${id}`], ['DELETE', `/api/blogs/${id}`],
];
const call = (method, path, token) => fetch(base + path, {
  method,
  headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  body: method === 'GET' ? undefined : '{}',
});

test('admin routes reject requests without a token', async () => {
  for (const [method, path] of adminOnly) {
    assert.equal((await call(method, path)).status, 401, `${method} ${path} must require a token`);
  }
});

test('admin routes reject signed-in non-admin users', async t => {
  t.mock.method(User, 'findById', () => ({ select: async () => ({ _id: id, role: 'user' }) }));
  const token = jwt.sign({ id }, process.env.JWT_SECRET);
  for (const [method, path] of adminOnly) {
    assert.equal((await call(method, path, token)).status, 401, `${method} ${path} must require admin role`);
  }
});

test('admin routes reject forged tokens', async () => {
  const forged = jwt.sign({ id }, 'not-the-server-secret');
  assert.equal((await call('GET', '/api/leads', forged)).status, 401);
});

test('hard-coded legacy admin login is gone', async () => {
  const response = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(response.status, 404);
});
