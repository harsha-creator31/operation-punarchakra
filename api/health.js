import { sendJson } from './_utils.js';

export default function handler(_req, res) {
  sendJson(res, 200, {
    status: 'ok',
    service: 'punarchakra',
    runtime: 'vercel-serverless',
    timestamp: new Date().toISOString(),
    env: {
      geminiConfigured: Boolean((process.env.GEMINI_API_KEY || '').trim()),
      dbConfigured: Boolean(
        (process.env.DATABASE_URL || '').trim() ||
          ((process.env.SQL_HOST || '').trim() && (process.env.SQL_DB_NAME || '').trim())
      ),
    },
  });
}
