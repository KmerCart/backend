/**
 * Signed client for the KmerCart Logistics NestJS sandbox (Base44).
 * Adapted from the sandbox handover v2 bridge.ts. Sandbox only: there is no production switch here.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';

export const SANDBOX_BASE_URL = 'https://kmer-cart-logistics.base44.app/functions';

export const SANDBOX_EVENT_TYPES = [
  'shipment.collected',
  'shipment.ready_for_pickup',
  'shipment.delivered',
] as const;
export type SandboxEventType = (typeof SANDBOX_EVENT_TYPES)[number];

const ROUTES = {
  pudos: 'sandboxPudos',
  quote: 'sandboxQuote',
  shipment: 'sandboxShipment',
  status: 'sandboxShipmentStatus',
  tracking: 'sandboxShipmentTracking',
} as const;
export type LogisticsOperation = keyof typeof ROUTES;

/** Error from the logistics API, carrying its error code (e.g. QUOTE_EXPIRED) when it sent one. */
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

export function sandboxConfigured(): boolean {
  return (
    process.env.KC_MODE === 'sandbox' &&
    process.env.KMERCART_SANDBOX_URL === SANDBOX_BASE_URL &&
    (process.env.KC_REQUEST_SECRET?.length ?? 0) >= 32 &&
    (process.env.KC_EVENT_SECRET?.length ?? 0) >= 32
  );
}

function key(name: 'KC_REQUEST_SECRET' | 'KC_EVENT_SECRET'): string {
  const k = process.env[name];
  if (!k || k.length < 32 || process.env.KC_MODE !== 'sandbox') {
    throw new LogisticsError('NOT_CONFIGURED', 503, 'Sandbox configuration required');
  }
  return k;
}

export function sign(secret: string, operation: string, time: string, body: Buffer): string {
  return createHmac('sha256', secret).update(operation + '.' + time + '.').update(body).digest('hex');
}

export async function callLogistics(
  op: LogisticsOperation,
  payload: object,
): Promise<Record<string, any>> {
  if (process.env.KMERCART_SANDBOX_URL !== SANDBOX_BASE_URL || !(op in ROUTES)) {
    throw new LogisticsError('NOT_CONFIGURED', 503, 'Sandbox URL or operation invalid');
  }
  const url = SANDBOX_BASE_URL + '/' + ROUTES[op];
  const body = Buffer.from(JSON.stringify({ ...payload, environment: 'sandbox' }));
  if (body.length > 16384) throw new LogisticsError('PAYLOAD_TOO_LARGE', 413, 'Body too large');
  const time = String(Math.floor(Date.now() / 1000));

  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
      headers: {
        'content-type': 'application/json',
        'x-kmercart-timestamp': time,
        'x-kmercart-signature': sign(key('KC_REQUEST_SECRET'), op, time, body),
      },
      body,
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
  if (!res.ok || !value || typeof value !== 'object' || value.error) {
    const code = typeof value?.error?.code === 'string' ? value.error.code : 'HTTP_' + res.status;
    const message =
      typeof value?.error?.message === 'string' ? value.error.message : 'Logistics HTTP ' + res.status;
    throw new LogisticsError(code, res.status, message);
  }
  return value;
}

export interface SandboxEvent {
  eventId: string;
  fulfilmentId: string;
  shipmentId: string;
  trackingNumber: string;
  sequence: number;
  type: SandboxEventType;
}

/** Verify and parse a signed sandbox callback. Returns null for anything that is not a valid event. */
export function readEvent(raw: Buffer, time: string, sig: string): SandboxEvent | null {
  if (
    !/^\d{10}$/.test(time || '') ||
    Math.abs(Date.now() / 1000 - Number(time)) > 300 ||
    !/^[a-f0-9]{64}$/.test(sig || '')
  ) {
    return null;
  }
  const expected = sign(key('KC_EVENT_SECRET'), 'shipment', time, raw);
  if (!timingSafeEqual(Buffer.from(expected), Buffer.from(sig))) return null;
  let e: any;
  try {
    e = JSON.parse(raw.toString('utf8'));
  } catch {
    return null;
  }
  if (
    e?.environment !== 'sandbox' ||
    !Number.isSafeInteger(e.sequence) ||
    e.sequence < 1 ||
    !SANDBOX_EVENT_TYPES.includes(e.type) ||
    ![e.eventId, e.fulfilmentId, e.shipmentId, e.trackingNumber].every(
      (v) => typeof v === 'string' && /^[\w-]{1,100}$/.test(v),
    )
  ) {
    return null;
  }
  if (SANDBOX_EVENT_TYPES[e.sequence - 1] !== e.type) return null;
  const { eventId, fulfilmentId, shipmentId, trackingNumber, sequence, type } = e;
  return { eventId, fulfilmentId, shipmentId, trackingNumber, sequence, type };
}
