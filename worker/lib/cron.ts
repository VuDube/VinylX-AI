import type { Env } from '../env';
import { getLatestFx } from '../connectors/fx';
import { cachePutJson } from './cache';

export async function refreshFx(env: Env): Promise<void> {
  await getLatestFx(env, undefined, true);
}

export async function warmManifest(env: Env): Promise<void> {
  const owner = env.GH_OWNER && env.GH_OWNER !== '<github-owner>' ? env.GH_OWNER : 'vinylx-ai';
  const repo = env.GH_REPO || 'vinylx-ai';
  const url = `https://raw.githubusercontent.com/${owner}/${repo}/gh-data/latest.json`;
  try {
    const res = await fetch(url, { headers: { 'User-Agent': 'VinylX-AI/1.0' } });
    if (!res.ok) return;
    const manifest = await res.json();
    await cachePutJson('manifest:latest', manifest, 900);
  } catch {
    // Manifest warm is best-effort on scheduled cron
  }
}
