import { Fingerprint, type FingerprintSchemaType } from '../../shared/schemas';
import type { Env } from '../env';
import { P_RESOLVER, P_VISION } from './prompts';
import { NEURON_RATES, sharedGovernor } from './quota';

const TEXT_MODEL = '@cf/qwen/qwen3-30b-a3b-fp8';
const VISION_MODEL = '@cf/meta/llama-4-scout-17b-16e-instruct';

function extractJsonObject(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced?.[1]?.trim() ?? trimmed;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
  }
  return JSON.parse(candidate);
}

function deterministicHeuristicParse(text: string): FingerprintSchemaType {
  const cleaned = text.trim();
  const barcodeMatch = cleaned.match(/\b(\d{13}|\d{12}|\d{8})\b/);
  const catMatch = cleaned.match(/\b([A-Z]{2,8}[-]?(?:LP|EP|CD)?\d{2,5}[A-Z]?)\b/);
  const yearMatch = cleaned.match(/\b(19[5-9]\d|20[0-2]\d)\b/);
  const isCdQuery = /\b(cd|compact disc|mp3|flac)\b/i.test(cleaned) && !/\b(vinyl|lp|12"|7")\b/i.test(cleaned);

  const labelMatch = cleaned.match(/\bon\s+([A-Z][A-Za-z0-9\s&']+?)(?:\s+(?:records|recordings|music))?(?:\s|$)/i);

  let artist = 'Unknown Artist';
  let title = cleaned;
  const dashSplit = cleaned.split(/\s+[-–—]\s+/);
  if (dashSplit.length >= 2 && dashSplit[0] && dashSplit[1]) {
    artist = dashSplit[0].trim();
    title = dashSplit.slice(1).join(' - ').trim();
  } else {
    // Strip trailing descriptors like "2xLP on Z Records"
    const words = cleaned
      .replace(/\b(2xlp|3xlp|lp|vinyl|japanese pressing|uk pressing)\b/gi, '')
      .replace(/\bon\s+[A-Za-z0-9\s&']+$/i, '')
      .trim();
    if (words) {
      title = words;
    }
  }

  return {
    artist,
    title: title || 'Vinyl Release',
    format: 'Vinyl',
    press_year: yearMatch ? Number(yearMatch[1]) : null,
    label: labelMatch?.[1]?.trim() ?? null,
    catalog_no: catMatch?.[1] ?? null,
    barcode_ean: barcodeMatch?.[1] ?? null,
    discogs_release_id: null,
    confidence: isCdQuery ? 0.25 : catMatch ? 0.78 : 0.6,
  };
}

async function runWorkersAiText(env: Env, promptText: string, repair = false): Promise<string | null> {
  if (!env.AI) return null;
  const rate = NEURON_RATES[TEXT_MODEL]?.typical ?? 8.27;
  const ok = await sharedGovernor.canSpendNeurons(env.VINYLX_CACHE, rate);
  if (!ok) return null;

  const userMsg = repair
    ? `${promptText}\nReturn ONLY valid JSON matching the schema. No prose.`
    : promptText;

  const res = (await env.AI.run(
    TEXT_MODEL,
    {
      messages: [
        { role: 'system', content: P_RESOLVER },
        { role: 'user', content: userMsg },
      ],
      temperature: 0.1,
      max_tokens: 400,
    },
    env.AI_GATEWAY_ID ? { gateway: { id: env.AI_GATEWAY_ID } } : undefined,
  )) as { response?: string; result?: { response?: string } };

  await sharedGovernor.recordNeurons(env.VINYLX_CACHE, rate);
  return res?.response ?? res?.result?.response ?? null;
}

async function runWorkersAiVision(env: Env, imageB64: string, repair = false): Promise<string | null> {
  if (!env.AI) return null;
  const rate = NEURON_RATES[VISION_MODEL]?.typical ?? 52.27;
  const ok = await sharedGovernor.canSpendNeurons(env.VINYLX_CACHE, rate);
  if (!ok) return null;

  const userText = repair
    ? 'Transcribe the vinyl sleeve/label. Return ONLY valid JSON matching the schema. No prose.'
    : 'Transcribe all visible artist, title, label, catalog number, year, and barcode digits from this vinyl record sleeve or center label.';

  const res = (await env.AI.run(
    VISION_MODEL,
    {
      messages: [
        { role: 'system', content: P_VISION },
        {
          role: 'user',
          content: [
            { type: 'text', text: userText },
            { type: 'image_url', image_url: { url: imageB64.startsWith('data:') ? imageB64 : `data:image/jpeg;base64,${imageB64}` } },
          ],
        },
      ],
      temperature: 0.1,
      max_tokens: 400,
    },
    env.AI_GATEWAY_ID ? { gateway: { id: env.AI_GATEWAY_ID } } : undefined,
  )) as { response?: string; result?: { response?: string } };

  await sharedGovernor.recordNeurons(env.VINYLX_CACHE, rate);
  return res?.response ?? res?.result?.response ?? null;
}

async function runOptionalGroqText(env: Env, text: string): Promise<string | null> {
  if (!env.GROQ_API_KEY) return null;
  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.GROQ_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'llama-3.3-70b-versatile',
      temperature: 0.1,
      max_tokens: 400,
      messages: [
        { role: 'system', content: P_RESOLVER },
        { role: 'user', content: text },
      ],
    }),
  });
  if (!res.ok) return null;
  const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
  return json.choices?.[0]?.message?.content ?? null;
}

export async function resolveFingerprintWithAi(
  env: Env,
  input: { kind: 'text' | 'photo'; text?: string; imageBase64?: string },
): Promise<{ fingerprint: FingerprintSchemaType; aiUsed: boolean }> {
  const tryParse = (raw: string | null): FingerprintSchemaType | null => {
    if (!raw) return null;
    try {
      const parsed = extractJsonObject(raw);
      const checked = Fingerprint.safeParse(parsed);
      return checked.success ? checked.data : null;
    } catch {
      return null;
    }
  };

  if (input.kind === 'photo' && input.imageBase64) {
    // 1. Workers AI Vision
    let raw = await runWorkersAiVision(env, input.imageBase64, false);
    let fp = tryParse(raw);
    if (!fp && raw) {
      raw = await runWorkersAiVision(env, input.imageBase64, true);
      fp = tryParse(raw);
    }
    if (fp) return { fingerprint: fp, aiUsed: true };

    // 2. Optional Gemini server runner (AI Studio preview / optional fallback)
    if (env.LOCAL_GEMINI_RUNNER) {
      const gemRaw = await env.LOCAL_GEMINI_RUNNER({
        kind: 'photo',
        systemInstruction: P_VISION,
        imageBase64: input.imageBase64,
        mimeType: 'image/jpeg',
      });
      fp = tryParse(gemRaw);
      if (fp) return { fingerprint: fp, aiUsed: true };
    }

    return {
      fingerprint: {
        artist: 'Unknown Artist',
        title: input.text?.trim() || 'Unidentified Sleeve',
        format: 'Vinyl',
        press_year: null,
        label: null,
        catalog_no: null,
        barcode_ean: null,
        discogs_release_id: null,
        confidence: 0.3,
      },
      aiUsed: false,
    };
  }

  const query = input.text?.trim() ?? '';
  // 1. Workers AI Text
  let raw = await runWorkersAiText(env, query, false);
  let fp = tryParse(raw);
  if (!fp && raw) {
    raw = await runWorkersAiText(env, query, true);
    fp = tryParse(raw);
  }
  if (fp) return { fingerprint: fp, aiUsed: true };

  // 2. Optional Groq
  const groqRaw = await runOptionalGroqText(env, query);
  fp = tryParse(groqRaw);
  if (fp) return { fingerprint: fp, aiUsed: true };

  // 3. Optional Gemini server runner (via @google/genai on Node server or REST)
  if (env.LOCAL_GEMINI_RUNNER) {
    const gemRaw = await env.LOCAL_GEMINI_RUNNER({
      kind: 'text',
      systemInstruction: P_RESOLVER,
      text: query,
    });
    fp = tryParse(gemRaw);
    if (fp) return { fingerprint: fp, aiUsed: true };
  }

  return { fingerprint: deterministicHeuristicParse(query), aiUsed: false };
}
