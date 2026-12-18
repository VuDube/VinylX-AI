import { GoogleGenAI } from '@google/genai';
import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { createServer as createViteServer } from 'vite';
import type { Env, KVNamespaceLike, LocalGeminiRunnerInput } from './worker/env';
import workerApp from './worker/index';

class InMemoryKv implements KVNamespaceLike {
  private readonly store = new Map<string, { value: string; expiresAt: number | null }>();

  async get<T = unknown>(key: string, options?: { type?: string } | 'text' | 'json'): Promise<T | null> {
    const rec = this.store.get(key);
    if (!rec) return null;
    if (rec.expiresAt !== null && rec.expiresAt < Date.now()) {
      this.store.delete(key);
      return null;
    }
    const mode = typeof options === 'string' ? options : options?.type ?? 'text';
    if (mode === 'json') {
      try {
        return JSON.parse(rec.value) as T;
      } catch {
        return null;
      }
    }
    return rec.value as unknown as T;
  }

  async put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void> {
    const expiresAt = options?.expirationTtl ? Date.now() + options.expirationTtl * 1000 : null;
    this.store.set(key, { value, expiresAt });
  }

  async delete(key: string): Promise<void> {
    this.store.delete(key);
  }
}

const localKv = new InMemoryKv();

const geminiApiKey = process.env.GEMINI_API_KEY;
const aiClient =
  geminiApiKey && geminiApiKey !== 'MY_GEMINI_API_KEY'
    ? new GoogleGenAI({
        apiKey: geminiApiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      })
    : null;

const FINGERPRINT_JSON_SCHEMA = {
  type: 'object',
  properties: {
    artist: { type: 'string' },
    title: { type: 'string' },
    format: { type: 'string', enum: ['Vinyl'] },
    press_year: { type: ['integer', 'null'] },
    label: { type: ['string', 'null'] },
    catalog_no: { type: ['string', 'null'] },
    barcode_ean: { type: ['string', 'null'] },
    discogs_release_id: { type: ['integer', 'null'] },
    confidence: { type: 'number' },
  },
  required: [
    'artist',
    'title',
    'format',
    'press_year',
    'label',
    'catalog_no',
    'barcode_ean',
    'discogs_release_id',
    'confidence',
  ],
};

async function runLocalGemini(input: LocalGeminiRunnerInput): Promise<string | null> {
  if (!aiClient) return null;
  try {
    const interactionInput =
      input.kind === 'photo' && input.imageBase64
        ? [
            {
              type: 'image' as const,
              mime_type: input.mimeType ?? 'image/jpeg',
              data: input.imageBase64.replace(/^data:image\/[a-zA-Z+]+;base64,/, ''),
            },
            {
              type: 'text' as const,
              text:
                input.text ??
                'Transcribe all visible vinyl sleeve or label details into the Fingerprint JSON schema.',
            },
          ]
        : (input.text ?? '');

    const interaction = await aiClient.interactions.create({
      model: 'gemini-4-hydrogen',
      input: interactionInput,
      system_instruction: input.systemInstruction,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: FINGERPRINT_JSON_SCHEMA,
      },
    });
    return interaction.output_text ?? null;
  } catch {
    return null;
  }
}

function buildLocalEnv(): Env {
  return {
    VINYLX_CACHE: localKv,
    AI_GATEWAY_ID: 'vinylx',
    GH_OWNER: process.env.GH_OWNER ?? '<github-owner>',
    GH_REPO: process.env.GH_REPO ?? 'vinylx-ai',
    DISPLAY_CURRENCY_DEFAULT: 'ZAR',
    ...(process.env.DISCOGS_TOKEN ? { DISCOGS_TOKEN: process.env.DISCOGS_TOKEN } : {}),
    ...(process.env.GH_DISPATCH_TOKEN ? { GH_DISPATCH_TOKEN: process.env.GH_DISPATCH_TOKEN } : {}),
    ...(process.env.TURNSTILE_SECRET_KEY
      ? { TURNSTILE_SECRET_KEY: process.env.TURNSTILE_SECRET_KEY }
      : {}),
    ...(process.env.GROQ_API_KEY ? { GROQ_API_KEY: process.env.GROQ_API_KEY } : {}),
    ...(geminiApiKey ? { GEMINI_API_KEY: geminiApiKey } : {}),
    LOCAL_GEMINI_RUNNER: runLocalGemini,
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', true);

  app.all('/api/*', async (req, res) => {
    try {
      const origin = `${req.protocol}://${req.get('host') ?? 'localhost:3000'}`;
      const targetUrl = new URL(req.originalUrl, origin);

      const chunks: Buffer[] = [];
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        for await (const chunk of req) {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        }
      }

      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) {
        if (typeof v === 'string') headers.set(k, v);
        else if (Array.isArray(v)) headers.set(k, v.join(', '));
      }

      const reqInit: RequestInit = {
        method: req.method,
        headers,
      };
      if (chunks.length > 0) {
        reqInit.body = new Uint8Array(Buffer.concat(chunks));
      }
      const webReq = new Request(targetUrl.toString(), reqInit);

      const workerRes = await workerApp.fetch(webReq, buildLocalEnv(), {
        waitUntil: (p: Promise<unknown>) => {
          p.catch(() => undefined);
        },
        passThroughOnException: () => undefined,
        props: {},
      });

      res.status(workerRes.status);
      workerRes.headers.forEach((val, key) => {
        if (key.toLowerCase() === 'transfer-encoding') return;
        res.setHeader(key, val);
      });

      if (!workerRes.body) {
        res.end();
        return;
      }

      const nodeStream = Readable.fromWeb(workerRes.body as unknown as import('stream/web').ReadableStream);
      nodeStream.pipe(res);
    } catch {
      res.status(500).json({ error: 'Busy right now — try again in a few seconds.' });
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve('dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
    app.get('*', async (req, res, next) => {
      try {
        const html = fs.readFileSync(path.resolve('index.html'), 'utf-8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, html);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(transformed);
      } catch (err) {
        next(err);
      }
    });
  }

  const port = Number(process.env.PORT ?? 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`VinylX-AI dev server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
