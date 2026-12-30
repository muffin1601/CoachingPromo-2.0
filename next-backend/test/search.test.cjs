// Product search matches what the visitor typed, including special characters.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');

let mongo, server, base;
before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri('search'));
  process.env.RESEND_API_KEY = 're_test_placeholder';
  const app = require('../app');
  const Product = require('../models/product');
  await Product.create([{ name: 'Tote Bag (A4)', slug: 'tote-a4', price: 1, sku: 'a' }, { name: 'Round Bottle', slug: 'bottle', price: 1, sku: 'b' }]);
  server = await new Promise(resolve => { const instance = app.listen(0, '127.0.0.1', () => resolve(instance)); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => { await new Promise(resolve => server.close(resolve)); await mongoose.disconnect(); await mongo.stop(); });

const search = async (query) => {
  const response = await fetch(`${base}/api/products-search/search?q=${encodeURIComponent(query)}`);
  return [response.status, ((await response.json()).results || []).map(product => product.slug)];
};
test('search treats special characters as text', async () => {
  assert.deepEqual(await search('BAG'), [200, ['tote-a4']]);
  assert.deepEqual(await search('(a4)'), [200, ['tote-a4']]);
  assert.deepEqual(await search('('), [200, ['tote-a4']]);
  assert.deepEqual(await search('.*'), [200, []]);
  assert.deepEqual(await search('[c++'), [200, []]);
});
