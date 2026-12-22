import type { ServerResponse } from 'node:http';
import {
  getServerGemini,
  inferResinMeta,
  parseLooseJson,
  readJsonBody,
  sendJson,
  type VercelRequest,
} from '../_utils.ts';

interface ScanOutput {
  item: string;
  resinCode: string;
  resinNumber: number | null;
  plasticShortName: string;
  verdict: 'Recyclable' | 'Not easily recyclable' | 'Check locally';
  confidence: 'High' | 'Medium' | 'Low';
  preparation: string;
  whereItGoes: string;
  localNote: string;
  askForBetterPhoto: boolean;
  modelUsed: string;
}

export default async function handler(req: VercelRequest, res: ServerResponse) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed.' });
    return;
  }

  const ai = getServerGemini();
  if (!ai) {
    sendJson(res, 503, {
      error:
        'GEMINI_API_KEY is not configured on this server yet. Add GEMINI_API_KEY in Vercel → Project Settings → Environment Variables and redeploy.',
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

  const imageDataUrl = typeof body['imageDataUrl'] === 'string' ? body['imageDataUrl'].trim() : '';
  const language = body['language'] === 'te' ? 'te' : 'en';

  const m = /^data:(image\/(?:jpeg|jpg|png|webp|gif|bmp|avif));base64,([\s\S]+)$/i.exec(imageDataUrl);
  if (!m || !m[1] || !m[2]) {
    sendJson(res, 400, { error: 'Please select or capture a clear JPEG, PNG, or WebP photo.' });
    return;
  }

  const cleanMime = m[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : m[1].toLowerCase();
  const cleanBase64 = m[2].replace(/\s+/g, '');

  const langNote =
    language === 'te'
      ? 'Write item, preparation, whereItGoes, and localNote in simple Telugu (తెలుగు). Keep resinCode, verdict, and confidence in exact English strings requested.'
      : 'Write all explanations in simple, everyday English with zero jargon.';

  const systemInstruction =
    'You are an accurate plastic sorting vision assistant for Punarchakra in India. Look at the photo carefully: clear water/soda bottles are typically "1 - PET"; opaque milk jugs, shampoo or detergent bottles are "2 - HDPE"; plumbing pipes or cable sheathing are "3 - PVC"; thin bags, milk pouches, squeeze bottles, and bubble wrap are "4 - LDPE"; bottle caps, curd tubs, food containers are "5 - PP"; thermocol/foam cups/trays are "6 - PS"; chips/biscuit wrappers and laminated pouches are "7 - Other". Never claim certainty if blurry or not plastic. Return a single valid JSON object with keys: item, resinCode, verdict, confidence, preparation, whereItGoes, localNote, askForBetterPhoto.';

  const promptText = `Identify the plastic item in this photo, its resin code ("1 - PET", "2 - HDPE", "3 - PVC", "4 - LDPE", "5 - PP", "6 - PS", "7 - Other", or "Unclear"), recyclability verdict ("Recyclable", "Not easily recyclable", or "Check locally"), confidence ("High", "Medium", or "Low"), preparation steps, where to drop it in India, and a short local note. ${langNote}`;

  const schema = {
    type: 'object' as const,
    properties: {
      item: { type: 'string' as const },
      resinCode: { type: 'string' as const },
      verdict: { type: 'string' as const, enum: ['Recyclable', 'Not easily recyclable', 'Check locally'] },
      confidence: { type: 'string' as const, enum: ['High', 'Medium', 'Low'] },
      preparation: { type: 'string' as const },
      whereItGoes: { type: 'string' as const },
      localNote: { type: 'string' as const },
      askForBetterPhoto: { type: 'boolean' as const },
    },
    required: ['item', 'resinCode', 'verdict', 'confidence', 'preparation', 'whereItGoes', 'localNote', 'askForBetterPhoto'],
  };

  const attempts = [
    { model: 'gemini-helium', useSchema: true },
    { model: 'gemini-4-neon', useSchema: true },
    { model: 'gemini-3.5-flash-lite', useSchema: false },
  ];

  let lastErr: unknown = null;
  for (const attempt of attempts) {
    try {
      const interaction = await ai.interactions.create({
        model: attempt.model,
        input: [
          { type: 'image', mime_type: cleanMime, data: cleanBase64 },
          { type: 'text', text: promptText },
        ],
        system_instruction: systemInstruction,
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
      const parsed = parseLooseJson<Partial<ScanOutput>>(raw);
      const resinCode = String(parsed.resinCode || 'Unclear').trim();
      const meta = inferResinMeta(`${resinCode} ${parsed.item || ''}`);
      const verdict: ScanOutput['verdict'] =
        parsed.verdict === 'Recyclable' ||
        parsed.verdict === 'Not easily recyclable' ||
        parsed.verdict === 'Check locally'
          ? parsed.verdict
          : meta.resinNumber === 1 || meta.resinNumber === 2 || meta.resinNumber === 5
          ? 'Recyclable'
          : meta.resinNumber === 3 || meta.resinNumber === 6 || meta.resinNumber === 7
          ? 'Not easily recyclable'
          : 'Check locally';
      const confidence: ScanOutput['confidence'] =
        parsed.confidence === 'High' || parsed.confidence === 'Medium' || parsed.confidence === 'Low'
          ? parsed.confidence
          : 'Medium';

      sendJson(res, 200, {
        result: {
          item: String(parsed.item || 'Plastic item').trim(),
          resinCode:
            meta.resinNumber !== null && resinCode === 'Unclear'
              ? `${meta.resinNumber} - ${meta.plasticShortName}`
              : resinCode,
          resinNumber: meta.resinNumber,
          plasticShortName: meta.plasticShortName,
          verdict,
          confidence,
          preparation: String(
            parsed.preparation || 'Empty completely, rinse out residue, dry well, and keep separate from wet waste.'
          ).trim(),
          whereItGoes: String(
            parsed.whereItGoes || 'Give clean dry plastic to your local kabadiwala or municipal dry waste bin.'
          ).trim(),
          localNote: String(
            parsed.localNote || 'Accepted plastics vary slightly by city and ward recycling facility.'
          ).trim(),
          askForBetterPhoto: Boolean(parsed.askForBetterPhoto ?? confidence === 'Low'),
          modelUsed: attempt.model,
        },
      });
      return;
    } catch (err) {
      lastErr = err;
      console.error(`Vercel /api/ai/scan attempt (${attempt.model}) failed:`, err);
    }
  }

  const msg = lastErr instanceof Error ? lastErr.message : 'Unable to scan photo right now.';
  sendJson(res, 502, {
    error: /API_KEY_INVALID|PERMISSION_DENIED/i.test(msg)
      ? 'GEMINI_API_KEY appears invalid on this server. Please update it in Environment Variables and redeploy.'
      : 'Could not identify the plastic from this photo. Please try a clearer, brighter photo.',
  });
}
