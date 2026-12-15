/**
 * Client for the KmerCart Logistics General Marketplace API (Base44).
 * One adapter for both environments: LOGISTICS_MODE=sandbox adds `x-kmercart-mode: sandbox`,
 * which keeps every call out of Base44's operational (production) records.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';

export const MARKETPLACE_BASE_URL = 'https://kmer-cart-logistics.base44.app/functions';

export type LogisticsMode = 'sandbox' | 'production';

/** Error from the logistics API, carrying its error code (e.g. TOWN_NOT_SERVED) when it sent one. */
export class LogisticsError extends Error {
  constructor(
    public readonly code: string,
    public readonly httpStatus: number,
    message: string,
  ) {
    super(message);
    this.name = 'LogisticsError';
  }
}

export function logisticsMode(): LogisticsMode {
  return process.env.LOGISTICS_MODE === 'production' ? 'production' : 'sandbox';
}

/** Feature switch plus credentials. Nothing is called unless this is true. */
export function logisticsConfigured(): boolean {
  return (
    process.env.LOGISTICS_ENABLED === 'true' &&
    (process.env.KMERCART_BASE_URL || MARKETPLACE_BASE_URL) === MARKETPLACE_BASE_URL &&
    (process.env.KMERCART_INTEGRATION_SECRET?.length ?? 0) >= 32 &&
    (process.env.KMERCART_WEBHOOK_SECRET?.length ?? 0) >= 32
  );
}

function secret(name: 'KMERCART_INTEGRATION_SECRET' | 'KMERCART_WEBHOOK_SECRET'): string {
  const k = process.env[name];
  if (!k || k.length < 32) throw new LogisticsError('NOT_CONFIGURED', 503, 'Logistics is not configured');
  return k;
}

export function signMarketplace(key: string, timestamp: string, rawBody: string | Buffer): string {
  return createHmac('sha256', key).update(timestamp + '.').update(rawBody).digest('hex');
}

const GET_OPS = new Set([
  'getPudoLocations',
  'getPudoDetails',
  'getNearestPudo',
  'getShipment',
  'getShipmentTracking',
  'getReturnStatus',
  'integrationHealthCheck',
]);
const POST_OPS = new Set([
  'calculateDeliveryQuote',
  'calculateDeliveryEstimate',
  'createShipment',
  'confirmSellerReadiness',
  'cancelShipment',
  'createReturnShipment',
]);

/** Operations that also deliver webhooks inside the request on Base44's side, so they can take longer. */
const SLOW_OPS = new Set(['createShipment', 'confirmSellerReadiness', 'cancelShipment', 'createReturnShipment']);

export async function callMarketplace(
  op: string,
  input: Record<string, any> = {},
): Promise<Record<string, any>> {
  if (!logisticsConfigured()) throw new LogisticsError('NOT_CONFIGURED', 503, 'Logistics is not configured');
  const isGet = GET_OPS.has(op);
  if (!isGet && !POST_OPS.has(op)) throw new LogisticsError('BAD_OPERATION', 500, 'Unknown logistics operation');

  let url = `${MARKETPLACE_BASE_URL}/${op}`;
  let body = '';
  if (isGet) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(input)) if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
    const s = qs.toString();
    if (s) url += `?${s}`;
  } else {
    body = JSON.stringify(input);
    if (Buffer.byteLength(body) > 16384) throw new LogisticsError('PAYLOAD_TOO_LARGE', 413, 'Body too large');
  }

  const timestamp = String(Date.now());
  const headers: Record<string, string> = {
    'x-kmercart-timestamp': timestamp,
    'x-kmercart-signature': signMarketplace(secret('KMERCART_INTEGRATION_SECRET'), timestamp, body),
  };
  if (!isGet) headers['content-type'] = 'application/json';
  if (logisticsMode() === 'sandbox') headers['x-kmercart-mode'] = 'sandbox';

  let res: Response;
  try {
    res = await fetch(url, {
      method: isGet ? 'GET' : 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(SLOW_OPS.has(op) ? 30_000 : 10_000),
      headers,
      body: isGet ? undefined : body,
    });
  } catch (err: any) {
    const timeout = err?.name === 'TimeoutError' || err?.name === 'AbortError';
    throw new LogisticsError(timeout ? 'TIMEOUT' : 'NETWORK', 504, 'Logistics service unreachable');
  }

  let value: any = null;
  try {
    value = await res.json();
  } catch {
    value = null;
  }
  if (!res.ok || !value || typeof value !== 'object' || value.ok === false) {
    const code = typeof value?.error?.code === 'string' ? value.error.code : 'HTTP_' + res.status;
    const message = typeof value?.error?.message === 'string' ? value.error.message : 'Logistics HTTP ' + res.status;
    throw new LogisticsError(code, res.status, message);
  }
  return value;
}

/**
 * Verify a webhook from KmerCart Logistics: HMAC-SHA256 over `<timestamp>.<raw body>` with
 * KMERCART_WEBHOOK_SECRET. Timestamp in epoch ms (or 10-digit seconds), within 5 minutes.
 */
export function verifyMarketplaceWebhook(raw: Buffer, timestamp: string, signature: string): boolean {
  if (!/^\d{10}(\d{3})?$/.test(timestamp || '') || !/^[a-f0-9]{64}$/i.test(signature || '')) return false;
  const sentAt = Number(timestamp.length === 10 ? `${timestamp}000` : timestamp);
  if (!Number.isFinite(sentAt) || Math.abs(Date.now() - sentAt) > 300_000) return false;
  let key: string;
  try {
    key = secret('KMERCART_WEBHOOK_SECRET');
  } catch {
    return false;
  }
  const expected = Buffer.from(signMarketplace(key, timestamp, raw));
  const given = Buffer.from(signature.toLowerCase());
  return expected.length === given.length && timingSafeEqual(expected, given);
}
