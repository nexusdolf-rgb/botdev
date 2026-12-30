// Gestion des images importées depuis le dashboard (bannières/images de bienvenue,
// panneaux tickets, MP de fermeture) : validation stricte, lecture locale sûre
// et sauvegarde miroir sur le dépôt GitHub privé si configuré.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const dns = require('node:dns').promises;
const net = require('node:net');
const backup = require('./backup');
const imgproxy = require('./imgproxy');
const { fetchJson, readLimitedBody } = require('./http');

const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;
const MAX_EXTERNAL_BYTES = 3 * 1024 * 1024;
const FILE_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,180}\.(?:png|jpe?g|gif|webp)$/i;
const MIME_BY_EXT = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
};

function uploadsDir() {
  return path.join(process.env.BOTDEV_DATA_DIR || path.join(__dirname, '..'), 'uploads');
}

function ensureUploadsDir() {
  const dir = uploadsDir();
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  try { fs.chmodSync(dir, 0o700); } catch {}
  return dir;
}

function extractFilename(value) {
  const raw = String(value || '').trim();
  if (!raw || raw.includes('..')) return '';
  const name = raw.startsWith('/api/uploads/') ? raw.slice('/api/uploads/'.length) : raw;
  if (!FILE_RE.test(name)) return '';
  return name;
}

function safeFilePath(file) {
  const name = extractFilename(file);
  if (!name) return '';
  const root = path.resolve(uploadsDir());
  const full = path.resolve(root, name);
  const rel = path.relative(root, full);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return '';
  return full;
}

function parseImageUpload(dataUrl) {
  if (typeof dataUrl !== 'string' || dataUrl.length > 3 * 1024 * 1024) return null;
  const match = dataUrl.match(/^data:image\/(png|jpeg|gif|webp);base64,([A-Za-z0-9+/]+={0,2})$/i);
  if (!match) return null;
  const type = `image/${match[1].toLowerCase()}`;
  const encoded = match[2];
  if (encoded.length % 4 !== 0) return null;
  const buffer = Buffer.from(encoded, 'base64');
  if (!buffer.length || buffer.length > MAX_UPLOAD_BYTES || buffer.toString('base64') !== encoded) return null;
  const signatures = {
    'image/png': buffer.length >= 24 && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
    'image/jpeg': buffer.length >= 4 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff,
    'image/gif': buffer.length >= 10 && ['GIF87a', 'GIF89a'].includes(buffer.subarray(0, 6).toString('ascii')),
    'image/webp': buffer.length >= 16 && buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP',
  };
  if (!signatures[type]) return null;
  const ext = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' }[type];
  return { buffer, type, ext };
}

async function validateRaster(buffer, expectedExt) {
  const sharp = require('sharp');
  const metadata = await sharp(buffer, { limitInputPixels: 20_000_000, failOn: 'error' }).metadata();
  const fmt = expectedExt ? String(expectedExt).replace('jpg', 'jpeg') : '';
  if (!metadata || !metadata.width || !metadata.height || metadata.width > 10000 || metadata.height > 10000) {
    throw new Error('dimensions invalides');
  }
  if (fmt && metadata.format !== fmt) throw new Error('format invalide');
  if (!['png', 'jpeg', 'gif', 'webp'].includes(metadata.format)) throw new Error('format invalide');
  return metadata;
}

function githubApiBase() {
  const raw = String(process.env.BOTDEV_GITHUB_API || 'https://api.github.com').replace(/\/$/, '');
  const parsed = new URL(raw);
  const host = parsed.hostname.toLowerCase();
  const isLocal = ['localhost', '127.0.0.1', '::1', '[::1]'].includes(host);
  const production = process.env.NODE_ENV === 'production' || process.env.RENDER === 'true';
  if (parsed.username || parsed.password || parsed.search || parsed.hash
    || (isLocal && (production || parsed.protocol !== 'http:'))
    || (!isLocal && (host !== 'api.github.com' || parsed.protocol !== 'https:' || parsed.port || parsed.pathname !== '/'))) {
    throw new Error('URL de l’API GitHub invalide.');
  }
  return parsed.origin + parsed.pathname.replace(/\/$/, '');
}

async function mirrorUploadToGithub(file, buffer) {
  if (!backup.enabled() || !FILE_RE.test(file)) return;
  const token = process.env.BOTDEV_GH_TOKEN;
  const repo = backup.repo();
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) return;
  const base = githubApiBase();
  const route = `/repos/${repo}/contents/uploads/${encodeURIComponent(file)}`;
  const res = await fetchJson(`${base}${route}`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ message: `Hoxera upload ${file}`, content: buffer.toString('base64') }),
  }, { timeoutMs: 12000, maxBytes: 2 * 1024 * 1024 });
  if (!res.response.ok) {
    throw new Error(`HTTP ${res.response.status}`);
  }
}

async function restoreUploadFromGithub(file) {
  if (!backup.enabled() || !FILE_RE.test(file)) return null;
  const token = process.env.BOTDEV_GH_TOKEN;
  const repo = backup.repo();
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) return null;
  const base = githubApiBase();
  const route = `/repos/${repo}/contents/uploads/${encodeURIComponent(file)}`;
  const res = await fetchJson(`${base}${route}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    },
  }, { timeoutMs: 12000, maxBytes: 4 * 1024 * 1024 });
  if (!res.response.ok || !res.json || typeof res.json.content !== 'string') return null;
  const encoded = res.json.content.replace(/\s/g, '');
  if (!encoded || encoded.length > Math.ceil(MAX_UPLOAD_BYTES / 3) * 4 + 8) return null;
  const buffer = Buffer.from(encoded, 'base64');
  if (!buffer.length || buffer.length > MAX_UPLOAD_BYTES) return null;
  const ext = path.extname(file).toLowerCase().slice(1);
  await validateRaster(buffer, ext);
  try {
    ensureUploadsDir();
    fs.writeFileSync(safeFilePath(file), buffer, { mode: 0o600 });
  } catch {}
  return buffer;
}

async function save(botId, guildId, dataUrl) {
  const image = parseImageUpload(dataUrl);
  if (!image) throw new Error('Image invalide · formats acceptés : PNG, JPEG, GIF, WebP (2 Mo maximum).');
  try {
    await validateRaster(image.buffer, image.ext);
  } catch {
    throw new Error('Fichier non reconnu comme image valide.');
  }
  const dir = ensureUploadsDir();
  const safeGuild = String(guildId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'guild';
  const file = `${botId}-${safeGuild}-${Date.now()}-${crypto.randomBytes(12).toString('hex')}.${image.ext}`;
  fs.writeFileSync(path.join(dir, file), image.buffer, { mode: 0o600, flag: 'wx' });
  mirrorUploadToGithub(file, image.buffer).catch((err) => {
    console.error('[Hoxera] miroir upload GitHub échoué :', err.message);
  });
  return { file, url: `/api/uploads/${file}`, buffer: image.buffer, type: image.type };
}

async function readBuffer(value) {
  const file = extractFilename(value);
  if (!file) return null;
  const full = safeFilePath(file);
  if (!full) return null;
  const ext = path.extname(file).toLowerCase();
  const mime = MIME_BY_EXT[ext] || '';
  if (!mime) return null;
  try {
    const stat = fs.lstatSync(full);
    if (stat.isFile() && stat.size > 0 && stat.size <= MAX_UPLOAD_BYTES) {
      return { file, fullPath: full, buffer: fs.readFileSync(full), mime };
    }
  } catch {}
  try {
    const restored = await restoreUploadFromGithub(file);
    if (restored) return { file, fullPath: full, buffer: restored, mime };
  } catch {}
  return null;
}

function isPrivateIp(ip) {
  if (!ip) return true;
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 192 && b === 0) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const norm = ip.toLowerCase();
    if (norm === '::' || norm === '::1') return true;
    if (norm.startsWith('fc') || norm.startsWith('fd') || norm.startsWith('fe80:')) return true;
    if (norm.startsWith('::ffff:')) return isPrivateIp(norm.slice(7));
    return false;
  }
  return true;
}

async function resolveExternalImage(url) {
  const raw = String(url || '').trim();
  if (!raw) return null;
  if (raw.startsWith('/api/uploads/')) {
    const hit = await readBuffer(raw);
    return hit ? hit.buffer : null;
  }
  if (imgproxy.isDiscordImageUrl(raw)) {
    const got = await imgproxy.fetchDiscordImage(raw);
    return got ? got.buffer : null;
  }
  let parsed;
  try { parsed = new URL(raw); } catch { return null; }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port) return null;
  const host = parsed.hostname.toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) return null;
  if (net.isIP(host)) {
    if (isPrivateIp(host)) return null;
  } else {
    let addrs = [];
    try { addrs = await dns.lookup(host, { all: true }); } catch { return null; }
    if (!addrs.length || addrs.some((a) => isPrivateIp(a.address))) return null;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(parsed.toString(), {
      redirect: 'error',
      signal: controller.signal,
      headers: { 'user-agent': 'HoxeraBot/1.0 (welcome image)' },
    });
    if (!response.ok) return null;
    const type = String(response.headers?.get?.('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!['image/png', 'image/jpeg', 'image/gif', 'image/webp'].includes(type)) return null;
    const buffer = await readLimitedBody(response, MAX_EXTERNAL_BYTES);
    if (!buffer.length) return null;
    await validateRaster(buffer);
    return buffer;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  uploadsDir,
  extractFilename,
  safeFilePath,
  parseImageUpload,
  save,
  readBuffer,
  resolveExternalImage,
};
