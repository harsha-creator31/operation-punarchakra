import type { ServerResponse } from 'node:http';
import { getServerGemini, readJsonBody, sendJson, type VercelRequest } from '../_utils.ts';

export default async function handler(req: VercelRequest, res: ServerResponse) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed.' });
    return;
  }

  const ai = getServerGemini();
  if (!ai) {
    sendJson(res, 503, {
      error: 'GEMINI_API_KEY is not configured on this server. Add it in Vercel Environment Variables and redeploy.',
    });
    return;
  }

  let body: Record<string, unknown>;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    sendJson(res, 400, { error: err instanceof Error ? err.message : 'Invalid request body.' });
    return;
  }

  const question = typeof body['question'] === 'string' ? body['question'].trim() : '';
  const language = body['language'] === 'te' ? 'te' : 'en';
  if (!question) {
    sendJson(res, 400, { error: 'Please ask a question about plastic recycling or Punarchakra.' });
    return;
  }

  const langRule =
    language === 'te' ? 'Reply clearly in simple Telugu (తెలుగు).' : 'Reply clearly in simple, plain English.';

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: question,
      system_instruction: `You are the Punarchakra AI Guide (contact: +91 76010 18477). ${langRule} Help citizens in India understand plastic resin codes, recycling prep, scrap prices, and local cleanups accurately. Never invent fake Punarchakra project totals.`,
      tools: [{ type: 'google_search' }],
      store: false,
    });

    const answer = interaction.output_text?.trim();
    if (!answer) {
      throw new Error('Empty AI answer.');
    }
    sendJson(res, 200, {
      answer,
      citations: [],
      toolsUsed: ['Web Search'],
      modelUsed: 'gemini-helium',
      confident: true,
    });
  } catch {
    try {
      const fb = await ai.interactions.create({
        model: 'gemini-3.5-flash-lite',
        input: question,
        system_instruction: `You are the Punarchakra AI Guide (contact: +91 76010 18477). ${langRule}`,
        store: false,
      });
      const answer = fb.output_text?.trim();
      if (!answer) throw new Error('Empty fallback answer.');
      sendJson(res, 200, {
        answer,
        citations: [],
        toolsUsed: [],
        modelUsed: 'gemini-3.5-flash-lite',
        confident: true,
      });
    } catch (err) {
      sendJson(res, 502, { error: err instanceof Error ? err.message : 'AI Guide is busy right now.' });
    }
  }
}
