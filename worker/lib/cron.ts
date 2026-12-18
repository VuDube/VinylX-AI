import type { Env } from '../env';
import { getLatestFx } from '../connectors/fx';
import { fetchLatestManifest } from './manifest';

export async function refreshFx(env: Env): Promise<void> {
  await getLatestFx(env, undefined, true);
}

export async function warmManifest(env: Env): Promise<void> {
  await fetchLatestManifest(env, undefined, true);
}
