import { GoogleGenAI } from '@google/genai';

export function sendJson(res, statusCode, data) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.statusCode = statusCode;
  res.end(JSON.stringify(data));
}

export function normalizeImageUrl(url) {
  if (!url || typeof url !== 'string') return '';
  if (url.startsWith('/src/assets/images/')) {
    return url.replace('/src/assets/images/', '/images/');
  }
  return url;
}

export async function readJsonBody(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return req.body;
  }
  if (typeof req.body === 'string' && req.body.trim()) {
    return JSON.parse(req.body);
  }
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    const maxBytes = 12 * 1024 * 1024;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Image payload is too large (max 12 MB).'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8').trim();
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('Invalid JSON request body.'));
      }
    });
    req.on('error', reject);
  });
}

let cachedClient = null;

export function getServerGemini() {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  if (!key) return null;
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({ apiKey: key });
  }
  return cachedClient;
}

export function parseLooseJson(raw) {
  const unfenced = String(raw || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const unwrap = (val) =>
    Array.isArray(val) && val.length > 0 && typeof val[0] === 'object' && val[0] !== null
      ? val[0]
      : val;
  try {
    return unwrap(JSON.parse(unfenced));
  } catch {
    const start = unfenced.indexOf('{');
    const end = unfenced.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return unwrap(JSON.parse(unfenced.slice(start, end + 1)));
    }
    throw new Error('AI response was not valid JSON.');
  }
}

export function inferResinMeta(resinCodeRaw) {
  const text = String(resinCodeRaw || '').toUpperCase();
  if (/\b1\b/.test(text) || /\bPETE?\b/.test(text)) return { resinNumber: 1, plasticShortName: 'PET' };
  if (/\b2\b/.test(text) || /\bHDPE\b/.test(text)) return { resinNumber: 2, plasticShortName: 'HDPE' };
  if (/\b3\b/.test(text) || /\bPVC\b/.test(text)) return { resinNumber: 3, plasticShortName: 'PVC' };
  if (/\b4\b/.test(text) || /\bLDPE\b/.test(text)) return { resinNumber: 4, plasticShortName: 'LDPE' };
  if (/\b5\b/.test(text) || /\bPP\b/.test(text) || text.includes('POLYPROPYLENE')) {
    return { resinNumber: 5, plasticShortName: 'PP' };
  }
  if (/\b6\b/.test(text) || /\bPS\b/.test(text) || text.includes('POLYSTYRENE') || text.includes('THERMOCOL')) {
    return { resinNumber: 6, plasticShortName: 'PS' };
  }
  if (/\b7\b/.test(text) || text.includes('OTHER') || text.includes('MLP') || text.includes('MULTI')) {
    return { resinNumber: 7, plasticShortName: 'Other' };
  }
  return { resinNumber: null, plasticShortName: 'Unclear' };
}

export async function openPgPoolIfConfigured() {
  const dbUrl = (process.env.DATABASE_URL || '').trim();
  const sqlHost = (process.env.SQL_HOST || '').trim();
  const sqlDb = (process.env.SQL_DB_NAME || '').trim();
  if (!dbUrl && !(sqlHost && sqlDb)) return null;

  const { Pool } = await import('pg');
  const useSqlSsl = process.env.SQL_SSL === 'true';
  return dbUrl
    ? new Pool({
        connectionString: dbUrl,
        ssl: dbUrl.includes('localhost') || dbUrl.includes('127.0.0.1') || dbUrl.includes('sslmode=disable')
          ? false
          : { rejectUnauthorized: false },
        max: 2,
      })
    : new Pool({
        host: sqlHost,
        port: Number(process.env.SQL_PORT) || 5432,
        user: process.env.SQL_USER,
        password: process.env.SQL_PASSWORD,
        database: sqlDb,
        ...(useSqlSsl ? { ssl: { rejectUnauthorized: false } } : {}),
        max: 2,
      });
}
