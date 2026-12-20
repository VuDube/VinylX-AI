import type { Context } from 'hono';
import { DEMO_FIXTURE_EAN, isValidBarcode } from '../../shared/ean';
import { IdentifyRequest } from '../../shared/schemas';
import type { FingerprintData } from '../../shared/types';
import {
  buildImageProxyUrl,
  resolveCoverArtGallery,
  resolveCoverArtUrl,
} from '../connectors/coverart';
import { searchDiscogsRelease } from '../connectors/discogs';
import { fetchItunesPreview } from '../connectors/itunes';
import {
  lookupMusicBrainzByBarcode,
  searchMusicBrainzCandidates,
} from '../connectors/musicbrainz';
import type { Env } from '../env';
import { resolveFingerprintWithAi, transcribeVoiceWithWhisper } from '../lib/ai';
import { classifyQueryIntent } from '../lib/ai-schemas';
import { consumeSubrequest, sharedGovernor, type RequestBudget } from '../lib/quota';
import { verifyTurnstile } from '../lib/turnstile';

async function hashKey(input: string): Promise<string> {
  const data = new TextEncoder().encode(input.trim().toLowerCase());
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .slice(0, 12)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function identify(
  c: Context<{ Bindings: Env; Variables: { budget: RequestBudget } }>,
) {
  const budget = c.get('budget');
  let rawBody: unknown;
  try {
    rawBody = await c.req.json();
  } catch {
    return c.json({ error: 'Invalid request payload' }, 400);
  }

  const parsed = IdentifyRequest.safeParse(rawBody);
  if (!parsed.success) {
    return c.json({ error: 'Please check your search input and try again.' }, 400);
  }

  const req = parsed.data;
  const remoteIp = c.req.header('CF-Connecting-IP') ?? null;
  const turnstileOk = await verifyTurnstile(
    req.turnstile_token,
    remoteIp,
    c.env,
    budget,
    'identify',
  );
  if (!turnstileOk) {
    return c.json({ error: 'Busy right now — try again in a few seconds.' }, 403);
  }

  if (req.kind === 'barcode' && req.barcode) {
    if (!isValidBarcode(req.barcode)) {
      return c.json({ error: 'That barcode checksum did not match a valid EAN or UPC.' }, 400);
    }
    const fpKey = `fp:v2:ean:${req.barcode}`;
    if (!consumeSubrequest(budget)) {
      return c.json({ error: 'Busy right now — try again in a few seconds.' }, 503);
    }
    const cached = await c.env.VINYLX_CACHE.get<FingerprintData>(fpKey, 'json');
    if (cached) {
      return c.json({
        ok: true,
        fingerprintKey: fpKey,
        fingerprint: cached,
        cached: true,
        matchCount: cached.mbid ? 1 : 0,
      });
    }

    const mb = await lookupMusicBrainzByBarcode(req.barcode, c.env, budget);
    if (mb.count === 0 || !mb.match) {
      const noMatchFp: FingerprintData = {
        artist: req.barcode === DEMO_FIXTURE_EAN ? 'Demo Fixture Pressing' : 'Unmatched Barcode',
        title: `Barcode ${req.barcode}`,
        format: 'Vinyl',
        press_year: null,
        label: null,
        catalog_no: null,
        barcode_ean: req.barcode,
        discogs_release_id: null,
        confidence: 0,
        query_intent: 'barcode',
        mbid: null,
      };
      await sharedGovernor.putKv(c.env.VINYLX_CACHE, fpKey, JSON.stringify(noMatchFp), {
        expirationTtl: 900,
        budget,
      });
      return c.json({
        ok: true,
        fingerprintKey: fpKey,
        fingerprint: noMatchFp,
        matchCount: 0,
        noMatch: true,
        isDemoFixture: req.barcode === DEMO_FIXTURE_EAN,
      });
    }

    const fp: FingerprintData = {
      ...mb.match,
      query_intent: 'barcode',
      ...(mb.candidates.length > 1 ? { candidates: mb.candidates } : {}),
    };
    const [gallery, cover, itunes] = await Promise.all([
      resolveCoverArtGallery(fp.mbid, budget),
      resolveCoverArtUrl(fp.mbid, budget),
      fetchItunesPreview(
        {
          term: `${fp.artist} ${fp.title}`,
          barcode: req.barcode,
          expectedArtist: fp.artist,
          expectedTitle: fp.title,
        },
        budget,
      ),
    ]);
    if (gallery.length > 0) fp.gallery = gallery;
    fp.cover_url =
      gallery[0]?.url ?? cover ?? (itunes?.artworkUrl ? buildImageProxyUrl(itunes.artworkUrl) : null);
    fp.preview_url = itunes?.previewUrl ?? null;
    fp.track_name = itunes?.trackName ?? null;
    fp.tracks = itunes?.tracks ?? [];

    await sharedGovernor.putKv(c.env.VINYLX_CACHE, fpKey, JSON.stringify(fp), {
      expirationTtl: 2592000,
      budget,
    });
    return c.json({ ok: true, fingerprintKey: fpKey, fingerprint: fp, matchCount: mb.count });
  }

  let resolvedText = req.text?.trim() ?? '';
  if (req.kind === 'voice') {
    if (c.env.ENABLE_VOICE_SEARCH !== 'true') {
      return c.json({ error: 'Voice search is disabled on this server.' }, 503);
    }
    if (!req.audio_b64) {
      return c.json({ error: 'Please record a short audio clip first.' }, 400);
    }
    const transcript = await transcribeVoiceWithWhisper(c.env, req.audio_b64, budget);
    if (!transcript) {
      return c.json({ error: 'Could not hear clearly — try typing your search.' }, 422);
    }
    resolvedText = transcript;
  }

  const intent = classifyQueryIntent(resolvedText);
  const cacheSeed = req.kind === 'photo' ? (req.image_b64?.slice(0, 512) ?? '') : resolvedText;
  const hash = await hashKey(`v2:${req.kind}:${intent}:${cacheSeed}`);
  const fpKey = `fp:${hash}`;

  if (req.kind !== 'photo') {
    if (consumeSubrequest(budget)) {
      const cached = await c.env.VINYLX_CACHE.get<FingerprintData>(fpKey, 'json');
      if (cached) {
        return c.json({
          ok: true,
          fingerprintKey: fpKey,
          fingerprint: cached,
          cached: true,
          matchCount: cached.candidates?.length ?? 1,
        });
      }
    }
  }

  // Artist-only browse skips speculative LLM album guessing & avoids mismatched single-album artwork
  if (req.kind !== 'photo' && intent === 'artist_only' && resolvedText) {
    const mbArtist = await searchMusicBrainzCandidates(
      { artist: resolvedText, title: resolvedText, intent: 'artist_only' },
      c.env,
      budget,
    );
    const artistFp: FingerprintData = {
      artist: mbArtist.candidates[0]?.artist ?? resolvedText,
      title: resolvedText,
      format: 'Vinyl',
      press_year: null,
      label: null,
      catalog_no: null,
      barcode_ean: null,
      discogs_release_id: null,
      confidence: 0.7,
      query_intent: 'artist_only',
      candidates: mbArtist.candidates,
      cover_url: null,
      preview_url: null,
      tracks: [],
    };
    await sharedGovernor.putKv(c.env.VINYLX_CACHE, fpKey, JSON.stringify(artistFp), {
      expirationTtl: 86400,
      budget,
    });
    return c.json({
      ok: true,
      fingerprintKey: fpKey,
      fingerprint: artistFp,
      aiUsed: false,
      matchCount: mbArtist.candidates.length,
    });
  }

  const aiRes = await resolveFingerprintWithAi(
    c.env,
    {
      kind: req.kind === 'photo' ? 'photo' : 'text',
      ...(resolvedText ? { text: resolvedText } : {}),
      ...(req.image_b64 ? { imageBase64: req.image_b64 } : {}),
    },
    budget,
  );

  const fp: FingerprintData = { ...aiRes.fingerprint, query_intent: intent };
  const mbRes = await searchMusicBrainzCandidates(
    { artist: fp.artist, title: fp.title, catalog_no: fp.catalog_no, intent },
    c.env,
    budget,
  );
  const mbMatch = mbRes.match;
  if (mbMatch) {
    if (fp.artist === 'Unknown Artist' && mbMatch.artist !== 'Unknown Artist') {
      fp.artist = mbMatch.artist;
    }
    if (!fp.label && mbMatch.label) fp.label = mbMatch.label;
    if (!fp.catalog_no && mbMatch.catalog_no) fp.catalog_no = mbMatch.catalog_no;
    if (!fp.press_year && mbMatch.press_year) fp.press_year = mbMatch.press_year;
    if (!fp.barcode_ean && mbMatch.barcode_ean) fp.barcode_ean = mbMatch.barcode_ean;
    fp.mbid = mbMatch.mbid ?? null;
    fp.confidence = Math.max(fp.confidence, mbMatch.confidence);
    if (mbMatch.track_name && !fp.track_name) fp.track_name = mbMatch.track_name;
  }
  if (mbRes.candidates.length > 1) {
    fp.candidates = mbRes.candidates;
  }

  const [gallery, cover, itunes, discogs] = await Promise.all([
    resolveCoverArtGallery(fp.mbid, budget),
    resolveCoverArtUrl(fp.mbid, budget),
    fetchItunesPreview(
      {
        term: `${fp.artist !== 'Unknown Artist' ? fp.artist : ''} ${fp.title}`.trim(),
        barcode: fp.barcode_ean,
        expectedArtist: fp.artist !== 'Unknown Artist' ? fp.artist : null,
        expectedTitle: fp.title,
      },
      budget,
    ),
    searchDiscogsRelease(
      `${fp.artist !== 'Unknown Artist' ? fp.artist : ''} ${fp.title} ${fp.catalog_no ?? ''}`.trim(),
      c.env,
      budget,
    ),
  ]);

  if (discogs) {
    fp.discogs_release_id = discogs.id;
    if (discogs.tracklist && discogs.tracklist.length > 0) {
      fp.tracks = discogs.tracklist.map((t) => `${t.position ? `${t.position} · ` : ''}${t.title}`);
    }
    if (discogs.lowest_price_zar) {
      fp.market_range_zar = {
        low: Math.round(discogs.lowest_price_zar),
        median: null,
        high: null,
      };
    }
  }

  if (gallery.length > 0) {
    fp.gallery = gallery;
  }
  fp.cover_url =
    gallery[0]?.url ??
    cover ??
    (itunes?.artworkUrl ? buildImageProxyUrl(itunes.artworkUrl) : null) ??
    (discogs?.thumb && discogs.thumb.startsWith('https://i.discogs.com/')
      ? buildImageProxyUrl(discogs.thumb)
      : null);
  fp.preview_url = itunes?.previewUrl ?? null;
  fp.track_name = fp.track_name ?? itunes?.trackName ?? null;
  if (!fp.tracks || fp.tracks.length === 0) {
    fp.tracks = itunes?.tracks ?? [];
  }

  await sharedGovernor.putKv(c.env.VINYLX_CACHE, fpKey, JSON.stringify(fp), {
    expirationTtl: 2592000,
    budget,
  });

  return c.json({
    ok: true,
    fingerprintKey: fpKey,
    fingerprint: fp,
    aiUsed: aiRes.aiUsed,
    matchCount: mbRes.candidates.length || 1,
    ...(req.kind === 'voice' ? { transcript: resolvedText } : {}),
  });
}
