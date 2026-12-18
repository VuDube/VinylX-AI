import type { FingerprintData } from '../../shared/types';
import type { Env } from '../env';
import { consumeSubrequest, sharedGovernor, utcDayKey, type RequestBudget } from '../lib/quota';
import { coarseIpHash } from '../lib/security';

export async function triggerDeepScanDispatch(
  env: Env,
  jobId: string,
  query: string,
  fp: FingerprintData,
  remoteIp: string | null | undefined,
  budget?: RequestBudget,
): Promise<boolean> {
  if (!env.GH_DISPATCH_TOKEN || !env.GH_OWNER || env.GH_OWNER === '<github-owner>') {
    return false;
  }

  const day = utcDayKey();
  const ipHash = await coarseIpHash(remoteIp, day);
  const allowed = await sharedGovernor.canDispatchDeepScan(env.VINYLX_CACHE, ipHash, day);
  if (!allowed) return false;
  if (budget && !consumeSubrequest(budget)) return false;

  const res = await fetch(
    `https://api.github.com/repos/${encodeURIComponent(env.GH_OWNER)}/${encodeURIComponent(env.GH_REPO || 'vinylx-ai')}/dispatches`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.GH_DISPATCH_TOKEN}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'VinylX-AI/1.0',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        event_type: 'deep-scan',
        client_payload: { jobId, query, fingerprint: fp },
      }),
    },
  );

  if (res.ok || res.status === 204) {
    await sharedGovernor.recordDeepScan(env.VINYLX_CACHE, ipHash, day);
    await sharedGovernor.putKv(
      env.VINYLX_CACHE,
      `job:${jobId}`,
      JSON.stringify({ status: 'queued', ts: Date.now() }),
      { expirationTtl: 86400, mandatory: true, day },
    );
    return true;
  }
  return false;
}
