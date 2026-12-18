import type { Env } from '../env';
import { consumeSubrequest, type RequestBudget } from './quota';

export async function verifyTurnstile(
  token: string,
  remoteIp: string | null,
  env: Env,
  budget?: RequestBudget,
): Promise<boolean> {
  // When TURNSTILE_SECRET_KEY is not yet configured (e.g. local preview before dashboard provisioning),
  // accept the client's local preview token while still rejecting empty tokens.
  if (!env.TURNSTILE_SECRET_KEY) {
    return token.length > 0 && token !== 'force-fail';
  }

  if (budget && !consumeSubrequest(budget)) {
    return false;
  }

  const form = new URLSearchParams();
  form.set('secret', env.TURNSTILE_SECRET_KEY);
  form.set('response', token);
  if (remoteIp) form.set('remoteip', remoteIp);

  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    body: form,
  });
  if (!res.ok) return false;
  const json = (await res.json()) as { success?: boolean };
  return json.success === true;
}
