import type { ServerResponse } from 'node:http';
import { getServerGemini, parseLooseJson, readJsonBody, sendJson, type VercelRequest } from '../../_utils.ts';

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

  const item = typeof body['item'] === 'string' ? body['item'].trim() : '';
  const resinCode = typeof body['resinCode'] === 'string' ? body['resinCode'].trim() : 'Unclear';
  const language = body['language'] === 'te' ? 'te' : 'en';
  const imageDataUrl = typeof body['imageDataUrl'] === 'string' ? body['imageDataUrl'].trim() : '';

  if (!item) {
    sendJson(res, 400, { error: 'Missing scanned item details.' });
    return;
  }

  const langNote =
    language === 'te'
      ? 'Write all text fields in simple, natural Telugu (తెలుగు). Keep INR rupee numbers clearly readable.'
      : 'Write all text fields in clear, practical, everyday English.';

  const promptText = `Give deeper, accurate, practical information about this scanned plastic item for a citizen in India:
- Scanned Item: ${item}
- Resin Code: ${resinCode}
${langNote}
Return a single valid JSON object with keys: overview, healthSafety, recyclingSteps (array of 3-5 short steps), scrapValueIndia, alternatives (array of 3 practical swaps), disposalTips, localNote.`;

  const m = imageDataUrl
    ? /^data:(image\/(?:jpeg|jpg|png|webp|gif|bmp|avif));base64,([\s\S]+)$/i.exec(imageDataUrl)
    : null;
  const userInput:
    | string
    | Array<{ type: 'image'; mime_type: string; data: string } | { type: 'text'; text: string }> =
    m && m[1] && m[2]
      ? [
          {
            type: 'image',
            mime_type: m[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : m[1].toLowerCase(),
            data: m[2].replace(/\s+/g, ''),
          },
          { type: 'text', text: promptText },
        ]
      : promptText;

  const schema = {
    type: 'object' as const,
    properties: {
      overview: { type: 'string' as const },
      healthSafety: { type: 'string' as const },
      recyclingSteps: { type: 'array' as const, items: { type: 'string' as const } },
      scrapValueIndia: { type: 'string' as const },
      alternatives: { type: 'array' as const, items: { type: 'string' as const } },
      disposalTips: { type: 'string' as const },
      localNote: { type: 'string' as const },
    },
    required: ['overview', 'healthSafety', 'recyclingSteps', 'scrapValueIndia', 'alternatives', 'disposalTips', 'localNote'],
  };

  for (const attempt of [
    { model: 'gemini-4-neon', useSchema: true },
    { model: 'gemini-helium', useSchema: true },
    { model: 'gemini-3.5-flash-lite', useSchema: false },
  ]) {
    try {
      const interaction = await ai.interactions.create({
        model: attempt.model,
        input: userInput,
        system_instruction:
          'You are Punarchakra’s senior materials & recycling guide in India. Cross-check resin facts accurately and give practical Indian recycling & scrap guidance.',
        ...(attempt.useSchema
          ? {
              response_format: {
                type: 'text' as const,
                mime_type: 'application/json' as const,
                schema,
              },
            }
          : {}),
        store: false,
      });

      const raw = interaction.output_text?.trim() || '';
      if (!raw) continue;
      const parsed = parseLooseJson<Record<string, unknown>>(raw);
      sendJson(res, 200, {
        details: {
          overview: String(parsed['overview'] || ''),
          healthSafety: String(parsed['healthSafety'] || ''),
          recyclingSteps: Array.isArray(parsed['recyclingSteps'])
            ? parsed['recyclingSteps'].map((s) => String(s)).filter(Boolean)
            : [],
          scrapValueIndia: String(parsed['scrapValueIndia'] || ''),
          alternatives: Array.isArray(parsed['alternatives'])
            ? parsed['alternatives'].map((s) => String(s)).filter(Boolean)
            : [],
          disposalTips: String(parsed['disposalTips'] || ''),
          localNote: String(parsed['localNote'] || ''),
          modelUsed: attempt.model,
        },
      });
      return;
    } catch (err) {
      console.error(`Vercel /api/ai/scan/details (${attempt.model}) failed:`, err);
    }
  }

  sendJson(res, 502, { error: 'Could not load extra AI information right now. Please try again.' });
}
