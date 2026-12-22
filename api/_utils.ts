import type { IncomingMessage, ServerResponse } from 'node:http';
import { GoogleGenAI } from '@google/genai';

export interface VercelRequest extends IncomingMessage {
  body?: unknown;
  query?: Record<string, string | string[] | undefined>;
}

export interface VercelResponse extends ServerResponse {
  status: (code: number) => VercelResponse;
  json: (payload: unknown) => VercelResponse;
}

export function setCorsAndJson(res: ServerResponse): void {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
}

export function sendJson(res: ServerResponse, statusCode: number, data: unknown): void {
  setCorsAndJson(res);
  res.statusCode = statusCode;
  res.end(JSON.stringify(data));
}

export async function readJsonBody(req: VercelRequest): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === 'string' && req.body.trim()) {
    return JSON.parse(req.body) as Record<string, unknown>;
  }
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    const maxBytes = 12 * 1024 * 1024;
    req.on('data', (chunk: Buffer) => {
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
        resolve(raw ? (JSON.parse(raw) as Record<string, unknown>) : {});
      } catch {
        reject(new Error('Invalid JSON request body.'));
      }
    });
    req.on('error', reject);
  });
}

let cachedClient: GoogleGenAI | null = null;

export function getServerGemini(): GoogleGenAI | null {
  const key = process.env['GEMINI_API_KEY']?.trim();
  if (!key) return null;
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({ apiKey: key });
  }
  return cachedClient;
}

export function parseLooseJson<T>(raw: string): T {
  const unfenced = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(unfenced) as T;
  } catch {
    const start = unfenced.indexOf('{');
    const end = unfenced.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(unfenced.slice(start, end + 1)) as T;
    }
    throw new Error('AI response was not valid JSON.');
  }
}

export function inferResinMeta(resinCodeRaw: string): {
  resinNumber: number | null;
  plasticShortName: string;
} {
  const text = (resinCodeRaw || '').toUpperCase();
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
