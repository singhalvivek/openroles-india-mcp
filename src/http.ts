export interface HttpInit {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  /** Longer than the default for one slow answer (a SuccessFactors feed of every job takes minutes). */
  timeoutMs?: number;
}

export interface HttpResult {
  status: number;
  url: string;
  text: string;
  json<T = unknown>(): T | null;
  /** Response headers, names in lower case, where the transport gives them (ETag and Last-Modified for conditional requests). */
  headers?: Record<string, string>;
  /** The body's bytes, kept only when it is gzip (a sitemap.xml.gz), which as text would be garbled. */
  bytes?: Uint8Array;
}

/** All network access goes through this, so tests can hand in recorded answers. */
export interface Http {
  request(url: string, init?: HttpInit): Promise<HttpResult>;
}

export class HttpError extends Error {
  constructor(
    message: string,
    readonly url: string,
    readonly code?: string,
  ) {
    super(message);
  }
}

export const result = (status: number, text: string, url: string, extra: { headers?: Record<string, string>; bytes?: Uint8Array } = {}): HttpResult => ({
  status,
  url,
  text,
  ...extra,
  json<T>() {
    try {
      return JSON.parse(text) as T;
    } catch {
      return null;
    }
  },
});

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Systems that give each employer its own subdomain on the same servers: every board on one of
 * them counts as one host for the limits below, or reading many boards at once would hit the
 * system with many times the rate meant for one host (Personio answered 429, 2026-12-05).
 */
const SHARED_HOSTS = [
  /(?:^|\.)(jobs\.personio\.(?:de|com))$/i,
  /(?:^|\.)(teamtailor\.com)$/i,
  /(?:^|\.)(recruitee\.com)$/i,
  /(?:^|\.)(keka\.com)$/i,
  /(?:^|\.)(zohorecruit\.(?:com\.au|[a-z]{2,3}))$/i,
  /(?:^|\.)(eightfold\.ai)$/i,
];
/** The host the per-host limits count a request under: the shared system for a board on one, else the host itself. */
export function politenessKey(host: string): string {
  for (const re of SHARED_HOSTS) {
    const m = host.match(re);
    if (m?.[1]) return m[1].toLowerCase();
  }
  return host.toLowerCase();
}
/**
 * Systems that want a slower pace than the default: Eightfold answered 429 to one request every
 * 2 seconds (2026-12-06), so its boards are read one request at a time, 3 seconds apart.
 */
const PACE: Record<string, { perHost: number; gapMs: number }> = { "eightfold.ai": { perHost: 1, gapMs: 3000 } };
const RETRY_STATUS = new Set([429, 500, 502, 503, 504]);

interface Slot {
  perHost: number;
  gapMs: number;
  active: number;
  next: number;
  waiting: (() => void)[];
}

/**
 * fetch with manners. At most `perHost` requests in flight to one host, their starts spaced
 * `gapMs` apart; 429 and 5xx are retried, honouring Retry-After up to 60 s, and so are dropped
 * connections. These are other companies' servers: a refresh must never look like an attack.
 */
export class FetchHttp implements Http {
  private slots = new Map<string, Slot>();
  private perHost: number;
  private gapMs: number;
  private timeoutMs: number;
  private retries: number;
  private userAgent: string;

  constructor(opts: { perHost?: number; gapMs?: number; timeoutMs?: number; retries?: number; userAgent?: string } = {}) {
    this.perHost = opts.perHost ?? 3;
    this.gapMs = opts.gapMs ?? 150;
    // Long enough for a whole board with descriptions: Greenhouse sends megabytes for a large employer.
    this.timeoutMs = opts.timeoutMs ?? 60_000;
    this.retries = opts.retries ?? 2;
    this.userAgent = opts.userAgent ?? "openroles-india-mcp";
  }

  async request(url: string, init: HttpInit = {}): Promise<HttpResult> {
    const host = politenessKey(new URL(url).host);
    let slot = this.slots.get(host);
    if (!slot) {
      const pace = PACE[host];
      slot = { perHost: Math.min(this.perHost, pace?.perHost ?? Infinity), gapMs: Math.max(this.gapMs, pace?.gapMs ?? 0), active: 0, next: 0, waiting: [] };
      this.slots.set(host, slot);
    }
    while (slot.active >= slot.perHost) await new Promise<void>((r) => slot.waiting.push(r));
    slot.active++;
    try {
      return await this.attempt(url, init, slot, 0);
    } finally {
      slot.active--;
      slot.waiting.shift()?.();
    }
  }

  private async attempt(url: string, init: HttpInit, slot: Slot, tries: number): Promise<HttpResult> {
    const now = Date.now();
    const at = Math.max(now, slot.next);
    slot.next = at + slot.gapMs;
    if (at > now) await sleep(at - now);

    let res: Response;
    let body: Uint8Array;
    try {
      res = await fetch(url, {
        method: init.method ?? "GET",
        body: init.body,
        headers: { "user-agent": this.userAgent, accept: "application/json", ...init.headers },
        signal: AbortSignal.timeout(init.timeoutMs ?? this.timeoutMs),
      });
      if (RETRY_STATUS.has(res.status) && tries < this.retries) {
        const after = Number(res.headers.get("retry-after"));
        await res.body?.cancel();
        await sleep(Math.min(Number.isFinite(after) && after > 0 ? after * 1000 : 2000 * 2 ** tries, 60_000));
        return this.attempt(url, init, slot, tries + 1);
      }
      // Inside the try: the timeout also covers reading the body, and a big board can run out of it there.
      body = new Uint8Array(await res.arrayBuffer());
    } catch (e) {
      const code = String((e as { cause?: { code?: string } }).cause?.code ?? (e as Error).name);
      // A name that does not resolve will not resolve on a retry either (Recruitee boards are subdomains).
      if (code === "ENOTFOUND" || tries >= this.retries) throw new HttpError(`${code} on ${url}`, url, code);
      await sleep(2000 * 2 ** tries);
      return this.attempt(url, init, slot, tries + 1);
    }
    // Decoded as res.text() would (UTF-8, a byte-order mark dropped).
    const text = new TextDecoder().decode(body);
    const headers = Object.fromEntries([...res.headers].map(([k, v]) => [k.toLowerCase(), v]));
    return result(res.status, text, res.url || url, { headers, ...(isGzip(body) ? { bytes: body } : {}) });
  }
}

/** Starts with gzip's magic number: a file served compressed as itself (sitemap.xml.gz), not by Content-Encoding. */
export const isGzip = (b: Uint8Array | undefined): b is Uint8Array => !!b && b.length > 2 && b[0] === 0x1f && b[1] === 0x8b;

/** Runs `fn` over `items`, at most `limit` at a time, keeping order. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    for (let i = next++; i < items.length; i = next++) out[i] = await fn(items[i] as T);
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}
