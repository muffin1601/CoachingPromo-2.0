const path = require('node:path');
const fs = require('node:fs');
require('dotenv').config({ path: path.join(__dirname, '.env') });
// Existing upload handlers resolve paths from cwd. Anchor them to this app.
process.chdir(__dirname);
for (const dir of ['products', 'blogs', 'categories', 'subcategories', 'slides', 'institutes']) {
  fs.mkdirSync(path.join(__dirname, 'uploads', dir), { recursive: true });
}
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const app = express();
app.disable('x-powered-by');
const allowedOrigins = new Set((process.env.CORS_ORIGINS || process.env.FRONTEND_URL || 'http://localhost:3000').split(',').map(value => value.trim()));
app.use(cors({ origin(origin, callback) { callback(null, !origin || allowedOrigins.has(origin)); } }));
// Payment webhooks are verified against the exact bytes received, so keep the
// raw body for that path only.
// Files are always uploaded as multipart (each route sets its own limit), so JSON
// and form bodies only carry text. The largest articles are around 10 KB.
const BODY_LIMIT = '1mb';
app.use(express.json({ limit: BODY_LIMIT, verify(req, res, buffer) { if (req.originalUrl.startsWith('/api/network/payments/')) req.rawBody = buffer; } }));
app.use(express.urlencoded({ limit: BODY_LIMIT, extended: true }));
app.get(['/health', '/api/health'], (req, res) => res.json({ service: 'coachingpromo-next-backend', status: 'ok' }));
app.get('/ready', (req, res) => {
  const ready = mongoose.connection.readyState === 1;
  res.status(ready ? 200 : 503).json({ service: 'coachingpromo-next-backend', database: ready ? 'connected' : 'unavailable' });
});
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));
const routes = [
  ['/api/blogs', 'blogRoutes'], ['/api/visitors', 'visitor'], ['/api/users', 'userRoutes'],
  ['/api/orders', 'orderRoutes'], ['/api/leads', 'leadRoutes'], ['/api/enquiries', 'enquiryRoutes'],
  ['/api/deliveries', 'deliveryRoutes'],
  ['/api/categories', 'categoryRoutes'], ['/api/subcategories', 'subcategoryRoutes'],
  ['/api/products', 'productRoutes'], ['/api', 'emailRoutes'],
  ['/api/slides', 'bannerRoutes'], ['/api/products-search', 'searchRoutes'],
  ['/api', 'instituteRoutes'], ['/api/admin', 'adminstatsRoutes'], ['/', 'sitemap'],
];
for (const [prefix, module] of routes) app.use(prefix, require(`./routes/${module}`));
// CoachingPromo Institute Network (registration, partner pages, wallet, ads).
app.use('/api/network', require('./network'));
// Next owns HTML rendering and public page routes. This service returns JSON errors.
app.use((req, res) => res.status(404).json({ message: 'API endpoint not found' }));
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  const status = error.status || 500;
  res.status(status).json({ message: status < 500 ? error.message : 'Internal server error' });
});
module.exports = app;
