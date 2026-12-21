import {
  AuditorVerdict,
  type AuditorVerdictType,
  type FingerprintSchemaType,
} from '../../shared/schemas';
import type { FingerprintData, ListingData } from '../../shared/types';
import type { Env } from '../env';
import {
  AUDITOR_JSON_SCHEMA,
  deterministicHeuristicParse,
  extractJsonObject,
  FINGERPRINT_JSON_SCHEMA,
  resolveDeterministicFingerprint,
  tryParseFingerprint,
} from './ai-schemas';
import { P_AUDITOR, P_RESOLVER, P_VISION } from './prompts';
import {
  computeActualNeurons,
  consumeSubrequest,
  NEURON_RATES,
  sharedGovernor,
  type RequestBudget,
} from './quota';

const TEXT_MODEL = '@cf/qwen/qwen3-30b-a3b-fp8';
const VISION_MODEL = '@cf/meta/llama-4-scout-17b-16e-instruct';
const WHISPER_MODEL = '@cf/openai/whisper-large-v3-turbo';

interface WorkersAiResponse {
  response?: string;
  text?: string;
  usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
  result?: {
    response?: string;
    text?: string;
    usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
  };
}

function gatewayOptions(env: Env) {
  return env.AI_GATEWAY_ID ? { gateway: { id: env.AI_GATEWAY_ID, cacheTtl: 86400 } } : undefined;
}

async function runWorkersAiChat(
  env: Env,
  model: string,
  messages: unknown[],
  schema: Record<string, unknown>,
  budget?: RequestBudget,
): Promise<string | null> {
  if (!env.AI) return null;
  const est = NEURON_RATES[model]?.typical ?? 10;
  if (!(await sharedGovernor.canSpendNeurons(env.VINYLX_CACHE, est, undefined, budget))) {
    return null;
  }

  const res = (await env.AI.run(
    model,
    {
      messages,
      temperature: 0.1,
      max_tokens: 400,
      response_format: { type: 'json_schema', json_schema: schema },
    },
    gatewayOptions(env),
  )) as WorkersAiResponse;

  const usage = res?.usage ?? res?.result?.usage;
  await sharedGovernor.recordNeurons(
    env.VINYLX_CACHE,
    computeActualNeurons(model, usage),
    undefined,
    budget,
  );
  return res?.response ?? res?.result?.response ?? null;
}

async function runOptionalGroqText(
  env: Env,
  text: string,
  budget?: RequestBudget,
): Promise<string | null> {
  if (!env.GROQ_API_KEY) return null;
  if (budget && !consumeSubrequest(budget)) return null;
  try {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'llama-3.3-70b-versatile',
        temperature: 0.1,
        max_tokens: 400,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: P_RESOLVER },
          { role: 'user', content: text },
        ],
      }),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    return json.choices?.[0]?.message?.content ?? null;
  } catch {
    return null;
  }
}

async function runDirectGeminiRest(
  env: Env,
  input: { systemInstruction: string; text?: string; imageBase64?: string },
  budget?: RequestBudget,
): Promise<string | null> {
  if (!env.GEMINI_API_KEY || env.GEMINI_API_KEY === 'MY_GEMINI_API_KEY') return null;
  if (budget && !consumeSubrequest(budget)) return null;
  try {
    const parts: Array<Record<string, unknown>> = [];
    if (input.imageBase64) {
      parts.push({
        inlineData: {
          mimeType: 'image/jpeg',
          data: input.imageBase64.replace(/^data:image\/[a-zA-Z+]+;base64,/, ''),
        },
      });
    }
    parts.push({ text: input.text ?? 'Return valid JSON matching the schema.' });

    const res = await fetch(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': env.GEMINI_API_KEY,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: input.systemInstruction }] },
          contents: [{ role: 'user', parts }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.1 },
        }),
      },
    );
    if (!res.ok) return null;
    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    return json.candidates?.[0]?.content?.parts?.[0]?.text ?? null;
  } catch {
    return null;
  }
}

export async function resolveFingerprintWithAi(
  env: Env,
  input: { kind: 'text' | 'photo'; text?: string; imageBase64?: string },
  budget?: RequestBudget,
): Promise<{ fingerprint: FingerprintSchemaType; aiUsed: boolean }> {
  if (input.kind === 'photo' && input.imageBase64) {
    const imgUrl = input.imageBase64.startsWith('data:')
      ? input.imageBase64
      : `data:image/jpeg;base64,${input.imageBase64}`;
    let raw = await runWorkersAiChat(
      env,
      VISION_MODEL,
      [
        { role: 'system', content: P_VISION },
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: 'Transcribe artist, title, label, catalog number, year, and barcode digits from this sleeve or label.',
            },
            { type: 'image_url', image_url: { url: imgUrl } },
          ],
        },
      ],
      FINGERPRINT_JSON_SCHEMA,
      budget,
    );
    let fp = tryParseFingerprint(raw);
    if (!fp && raw) {
      raw = await runWorkersAiChat(
        env,
        VISION_MODEL,
        [
          { role: 'system', content: P_VISION },
          {
            role: 'user',
            content: [
              {
                type: 'text',
                text: 'Return ONLY valid JSON matching the exact schema for this vinyl sleeve or label.',
              },
              { type: 'image_url', image_url: { url: imgUrl } },
            ],
          },
        ],
        FINGERPRINT_JSON_SCHEMA,
        budget,
      );
      fp = tryParseFingerprint(raw);
    }
    if (fp) return { fingerprint: fp, aiUsed: true };

    const gemRaw = env.LOCAL_GEMINI_RUNNER
      ? await env.LOCAL_GEMINI_RUNNER({
          kind: 'photo',
          systemInstruction: P_VISION,
          imageBase64: input.imageBase64,
          mimeType: 'image/jpeg',
        })
      : await runDirectGeminiRest(
          env,
          {
            systemInstruction: P_VISION,
            imageBase64: input.imageBase64,
          },
          budget,
        );
    fp = tryParseFingerprint(gemRaw);
    if (fp) return { fingerprint: fp, aiUsed: true };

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
  const deterministic = resolveDeterministicFingerprint(query);
  if (deterministic) {
    return { fingerprint: deterministic, aiUsed: false };
  }

  let raw = await runWorkersAiChat(
    env,
    TEXT_MODEL,
    [
      { role: 'system', content: P_RESOLVER },
      { role: 'user', content: query },
    ],
    FINGERPRINT_JSON_SCHEMA,
    budget,
  );
  let fp = tryParseFingerprint(raw);
  if (!fp && raw) {
    raw = await runWorkersAiChat(
      env,
      TEXT_MODEL,
      [
        { role: 'system', content: P_RESOLVER },
        { role: 'user', content: `${query}\nReturn ONLY valid JSON matching the schema.` },
      ],
      FINGERPRINT_JSON_SCHEMA,
      budget,
    );
    fp = tryParseFingerprint(raw);
  }
  if (fp) return { fingerprint: fp, aiUsed: true };

  fp = tryParseFingerprint(await runOptionalGroqText(env, query, budget));
  if (fp) return { fingerprint: fp, aiUsed: true };

  const gemRaw = env.LOCAL_GEMINI_RUNNER
    ? await env.LOCAL_GEMINI_RUNNER({ kind: 'text', systemInstruction: P_RESOLVER, text: query })
    : await runDirectGeminiRest(env, { systemInstruction: P_RESOLVER, text: query }, budget);
  fp = tryParseFingerprint(gemRaw);
  if (fp) return { fingerprint: fp, aiUsed: true };

  return { fingerprint: deterministicHeuristicParse(query), aiUsed: false };
}

export async function auditListingWithAi(
  env: Env,
  fp: FingerprintData,
  listing: ListingData,
  budget?: RequestBudget,
): Promise<AuditorVerdictType | null> {
  const prompt = JSON.stringify({
    fingerprint: {
      artist: fp.artist,
      title: fp.title,
      format: fp.format,
      catalog_no: fp.catalog_no,
      barcode_ean: fp.barcode_ean,
    },
    listing: {
      title: listing.title,
      format: listing.format,
      condition_raw: listing.condition_raw,
      url: listing.url,
    },
  });

  const raw = env.AI
    ? await runWorkersAiChat(
        env,
        TEXT_MODEL,
        [
          { role: 'system', content: P_AUDITOR },
          { role: 'user', content: prompt },
        ],
        AUDITOR_JSON_SCHEMA,
        budget,
      )
    : env.LOCAL_GEMINI_RUNNER
      ? await env.LOCAL_GEMINI_RUNNER({
          kind: 'auditor',
          systemInstruction: P_AUDITOR,
          text: prompt,
        })
      : await runDirectGeminiRest(
          env,
          {
            systemInstruction: P_AUDITOR,
            text: prompt,
          },
          budget,
        );

  if (!raw) return null;
  try {
    const checked = AuditorVerdict.safeParse(extractJsonObject(raw));
    return checked.success ? checked.data : null;
  } catch {
    return null;
  }
}

export async function transcribeVoiceWithWhisper(
  env: Env,
  audioB64: string,
  budget?: RequestBudget,
): Promise<string | null> {
  if (env.ENABLE_VOICE_SEARCH !== 'true' || !env.AI) return null;
  const est = NEURON_RATES[WHISPER_MODEL]?.typical ?? 46.63;
  if (!(await sharedGovernor.canSpendNeurons(env.VINYLX_CACHE, est, undefined, budget))) return null;

  const clean = audioB64.replace(/^data:audio\/[a-zA-Z0-9.+-]+;base64,/, '');
  const res = (await env.AI.run(
    WHISPER_MODEL,
    { audio: clean },
    gatewayOptions(env),
  )) as WorkersAiResponse;

  await sharedGovernor.recordNeurons(env.VINYLX_CACHE, est, undefined, budget);
  const transcript = res?.text ?? res?.result?.text ?? '';
  return transcript.trim() || null;
}
