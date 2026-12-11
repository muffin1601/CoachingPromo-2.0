const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const multer = require('multer');
const QRCode = require('qrcode');

// Logo / cover uploads: in-memory, 5 MB, images only, re-encoded with sharp to
// WebP (which also strips metadata and any non-image payload).
const UPLOAD_DIR = path.join(__dirname, '..', '..', 'uploads', 'institutes');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter(_req, file, callback) {
    callback(null, ['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.mimetype));
  },
});

const SIZES = { logo: { width: 400, height: 400, fit: 'inside' }, cover: { width: 1600, height: 500, fit: 'cover' } };

async function saveImage(buffer, instituteId, kind) {
  const sharp = require('sharp');
  const size = SIZES[kind];
  const name = `${instituteId}-${kind}-${crypto.randomBytes(6).toString('hex')}.webp`;
  await sharp(buffer, { limitInputPixels: 40e6 }).rotate().resize({ ...size, withoutEnlargement: true }).webp({ quality: 82 }).toFile(path.join(UPLOAD_DIR, name));
  return `/uploads/institutes/${name}`;
}

function removeImage(publicPath) {
  if (!publicPath || !publicPath.startsWith('/uploads/institutes/')) return;
  const file = path.join(UPLOAD_DIR, path.basename(publicPath));
  fs.promises.unlink(file).catch(() => {});
}

const siteUrl = () => (process.env.PUBLIC_SITE_URL || process.env.FRONTEND_URL || 'https://www.coachingpromo.in').replace(/\/$/, '');
const publicPageUrl = (slug, ref) => `${siteUrl()}/institute/${encodeURIComponent(slug)}${ref ? `?ref=${encodeURIComponent(ref)}` : ''}`;

async function qrFor(slug, format) {
  const text = publicPageUrl(slug, 'qr');
  const options = { errorCorrectionLevel: 'M', margin: 2, color: { dark: '#0f172a', light: '#ffffff' } };
  if (format === 'png') return QRCode.toBuffer(text, { ...options, type: 'png', width: 1024 });
  return QRCode.toString(text, { ...options, type: 'svg', width: 512 });
}

module.exports = { upload, saveImage, removeImage, qrFor, publicPageUrl, siteUrl };
