// Homepage hero slides on a throwaway in-memory MongoDB.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'slides-test-secret';
process.env.NETWORK_JOBS = 'off';
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { MongoMemoryServer } = require('mongodb-memory-server');
const app = require('../app');
const User = require('../models/user');
const Slide = require('../models/banner');

let mongo, server, base, adminToken, userToken;
before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Promise.all(mongoose.modelNames().map(name => mongoose.model(name).syncIndexes()));
  const adminUser = await User.create({ name: 'Admin', email: 'admin@example.invalid', password: 'x'.repeat(10), role: 'admin' });
  const shopper = await User.create({ name: 'Shopper', email: 'shop@example.invalid', password: 'x'.repeat(10) });
  adminToken = jwt.sign({ id: adminUser._id }, process.env.JWT_SECRET);
  userToken = jwt.sign({ id: shopper._id }, process.env.JWT_SECRET);
  // As stored today: absolute URLs on the old host, no button fields.
  await Slide.create({ id: 2, type: 'image', title: 'Second', subtitle: 'B', src: 'https://coachingpromo.in/uploads/slides/2.jpeg' });
  await Slide.create({ id: 1, type: 'image', title: 'First', subtitle: 'A', src: 'http://www.coachingpromo.in/uploads/slides/1.jpeg' });
  await Slide.create({ id: 3, type: 'image', title: 'Hidden', src: '/uploads/slides/3.webp', isActive: false });
  server = await new Promise(resolve => { const instance = app.listen(0, '127.0.0.1', () => resolve(instance)); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  await new Promise(resolve => server.close(resolve));
  await mongoose.disconnect();
  await mongo.stop();
});
const call = (method, url, body, token) => fetch(base + url, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });

test('the homepage gets active slides in order, with old-host image URLs served locally', async () => {
  const slides = await (await call('GET', '/api/slides/active')).json();
  assert.deepEqual(slides.map(slide => slide.title), ['First', 'Second']);
  assert.deepEqual(slides.map(slide => slide.src), ['/uploads/slides/1.jpeg', '/uploads/slides/2.jpeg']);
  assert.deepEqual(Object.keys(slides[0]).sort(), ['alt', 'buttonText', 'id', 'link', 'src', 'subtitle', 'title', 'type']);
  // Stored values are not modified.
  assert.equal((await Slide.findOne({ id: 1 }).lean()).src, 'http://www.coachingpromo.in/uploads/slides/1.jpeg');
});

test('admins can set and clear a button link; unsafe links are refused', async () => {
  for (const link of ['javascript:alert(1)', '//evil.example/x', 'ftp://files.example']) {
    const response = await call('PUT', '/api/slides/update/1', { link }, adminToken);
    assert.equal(response.status, 400, link);
  }
  const saved = await (await call('PUT', '/api/slides/update/1', { buttonText: 'Shop T-shirts', link: '/categories/apparel-accessories', alt: 'Students in branded T-shirts' }, adminToken)).json();
  assert.equal(saved.link, '/categories/apparel-accessories');
  let first = (await (await call('GET', '/api/slides/active')).json())[0];
  assert.deepEqual([first.buttonText, first.link, first.alt], ['Shop T-shirts', '/categories/apparel-accessories', 'Students in branded T-shirts']);
  await call('PUT', '/api/slides/update/1', { buttonText: '', link: '' }, adminToken);
  first = (await (await call('GET', '/api/slides/active')).json())[0];
  assert.deepEqual([first.buttonText, first.link], ['', '']);
  assert.equal((await call('PUT', '/api/slides/update/1', { link: '/x' }, userToken)).status, 401);
});

test('hiding and showing a slide', async () => {
  await call('PUT', '/api/slides/update/2', { isActive: false }, adminToken);
  assert.deepEqual((await (await call('GET', '/api/slides/active')).json()).map(slide => slide.title), ['First']);
  await call('PUT', '/api/slides/update/2', { isActive: true }, adminToken);
  assert.deepEqual((await (await call('GET', '/api/slides/active')).json()).map(slide => slide.title), ['First', 'Second']);
  // The admin list still shows every slide.
  assert.equal((await (await call('GET', '/api/slides/get-all')).json()).length, 3);
});
