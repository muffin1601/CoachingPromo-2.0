// Stand-ins for the email provider and the CRM, for testing enquiries without
// sending a real email or creating a real CRM lead. Listens on this machine only.
//
//   node scripts/fake-services.cjs        # http://127.0.0.1:5999 (FAKE_PORT to change)
//
// Start the backend with  RESEND_BASE_URL=http://127.0.0.1:5999 RESEND_API_KEY=fake
// and both the backend and the frontend with
//   CRM_API_URL=http://127.0.0.1:5999/api/coachinpromo/capture-lead CRM_API_KEY=fake
// Also set MONGO_URI to a test database: enquiries are saved there.
//
// GET /  lists what was received. To test failures, POST / with JSON such as
// {"email":500} or {"crm":503} (200 = working again), or {"crm":"lost"}: received, but
// the connection drops before the answer. Repeats of a message are recognised by
// their id, as the real services do.
const http = require('node:http');

const PATHS = { '/emails': 'email', '/api/coachinpromo/capture-lead': 'crm' };
const status = { email: 200, crm: 200 };
const received = [];
const known = new Set();

http.createServer((req, res) => {
  let body = '';
  req.on('data', chunk => { body += chunk; });
  req.on('end', () => {
    const reply = (code, data) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(data, null, 2)); };
    if (req.url === '/' && req.method === 'GET') return reply(200, { status, received });
    let data;
    try { data = JSON.parse(body); } catch { return reply(400, { message: 'Invalid JSON' }); }
    if (req.url === '/') return reply(200, Object.assign(status, data));
    const service = PATHS[req.url];
    if (!service) return reply(404, { message: 'Unknown path' });
    const id = service === 'email' ? req.headers['idempotency-key'] : data.externalId;
    const lost = status[service] === 'lost';
    if (status[service] !== 200 && !lost) return reply(status[service], { name: 'fake_error', message: 'Forced failure', error: 'Forced failure' });
    const attachments = data.attachments?.map(({ filename, content }) => ({ filename, bytes: Buffer.from(content, 'base64').length }));
    const repeat = Boolean(id) && known.has(`${service}:${id}`);
    known.add(`${service}:${id}`);
    if (!repeat) received.push({ service, ...data, ...(attachments ? { attachments } : {}) });
    console.log(service, repeat ? '(repeat)' : '', data.subject || data.name);
    if (lost) return req.socket.destroy();
    return reply(200, { success: true, id: `fake-${received.length}` });
  });
}).listen(Number(process.env.FAKE_PORT || 5999), '127.0.0.1', function ready() { console.log(`Fake email and CRM on http://127.0.0.1:${this.address().port}`); });
