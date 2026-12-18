import { z } from 'zod';

export const Fingerprint = z.object({
  artist: z.string().min(1),
  title: z.string().min(1),
  format: z.literal('Vinyl'),
  press_year: z.number().int().min(1900).max(2100).nullable(),
  label: z.string().nullable(),
  catalog_no: z.string().nullable(),
  barcode_ean: z.string().regex(/^\d{8}$|^\d{12,14}$/).nullable(),
  discogs_release_id: z.number().int().positive().nullable(),
  confidence: z.number().min(0).max(1),
});

export type FingerprintSchemaType = z.infer<typeof Fingerprint>;

export const Listing = z.object({
  store: z.string(),
  store_country: z.string().length(2),
  url: z.string().url(),
  title: z.string(),
  format: z.string(),
  condition_raw: z.string().nullable(),
  condition_goldmine: z.enum(['M', 'NM', 'VG+', 'VG', 'G+', 'G', 'F', 'P']).nullable(),
  grade_flags: z.array(z.string()).default([]),
  price: z.number().positive(),
  currency: z.string().length(3),
  price_zar: z.number().positive(),
  in_stock: z.boolean(),
  ships_to: z.enum(['direct', 'forwarder', 'local', 'unknown', 'blocked']),
  shipping_zar: z.number().min(0).nullable(),
  image: z.string().url().nullable(),
  match_score: z.number().min(0).max(100),
  landed: z.object({
    customs: z.number(),
    duty: z.number(),
    atv: z.number().nullable(),
    import_vat: z.number(),
    clearance: z.number(),
    total: z.number(),
    regime: z.enum(['standard', 'de_minimis', 'local']),
  }),
  fetched_at: z.string().datetime(),
});

export type ListingSchemaType = z.infer<typeof Listing>;

export const IdentifyRequest = z
  .object({
    kind: z.enum(['text', 'barcode', 'photo', 'voice']),
    text: z.string().max(500).optional(),
    barcode: z.string().regex(/^\d{8}$|^\d{12,14}$/).optional(),
    image_b64: z.string().max(2_000_000).optional(),
    turnstile_token: z.string().default(''),
  })
  .strict();

export type IdentifyRequestType = z.infer<typeof IdentifyRequest>;

export const AuditorVerdict = z.object({
  verdict: z.enum(['accept', 'reject', 'flag']),
  reason_code: z.enum([
    'cd_mismatch',
    'digital_download',
    'barcode_mismatch',
    'catno_mismatch',
    'spam_domain',
    'grade_conflict',
    'ok',
  ]),
  note: z.string().max(120),
});
