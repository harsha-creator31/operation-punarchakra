import type { ServerResponse } from 'node:http';
import { sendJson, type VercelRequest } from './_utils.ts';

export default function handler(_req: VercelRequest, res: ServerResponse) {
  sendJson(res, 200, {
    status: 'ok',
    service: 'punarchakra',
    runtime: 'vercel-serverless',
    timestamp: new Date().toISOString(),
    env: {
      geminiConfigured: Boolean(process.env['GEMINI_API_KEY']?.trim()),
      dbConfigured: Boolean(
        process.env['DATABASE_URL']?.trim() ||
          (process.env['SQL_HOST']?.trim() && process.env['SQL_DB_NAME']?.trim())
      ),
    },
  });
}
