import { SourceError } from './types';

export type Fetch = (
  url: string,
  init: { headers: Record<string, string>; signal: AbortSignal },
) => Promise<Response>;

export interface HttpOptions {
  label: string;
  fetch: Fetch;
  /** Requests allowed in any 60 seconds. */
  perMinute: number;
  retries?: number;
  timeoutMs?: number;
  /** Replaced in tests. */
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  random?: () => number;
}

const BASE_DELAY = 1000;
const MAX_DELAY = 30_000;

/** JSON over HTTPS with a request limit, a timeout, and retries with exponential backoff and jitter. */
export class HttpClient {
  private readonly sent: number[] = [];
  private queue: Promise<unknown> = Promise.resolve();
  private readonly o: Required<HttpOptions>;

  constructor(options: HttpOptions) {
    this.o = {
      retries: 3,
      timeoutMs: 20_000,
      sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      now: Date.now,
      random: Math.random,
      ...options,
    };
  }

  /** Requests from one client run one at a time, so the limit also holds when two searches overlap. */
  getJson(url: string, headers: Record<string, string> = {}): Promise<unknown> {
    const result = this.queue.then(() => this.attempt(url, headers));
    this.queue = result.catch(() => undefined);
    return result;
  }

  private async attempt(url: string, headers: Record<string, string>): Promise<unknown> {
    for (let tries = 0; ; tries++) {
      await this.waitForSlot();
      const outcome = await this.once(url, headers);
      if ('data' in outcome) return outcome.data;
      if (!outcome.retry || tries >= this.o.retries) throw outcome.error;
      // Half fixed, half random, so clients that failed together do not retry together.
      const backoff = BASE_DELAY * 2 ** tries * (0.5 + this.o.random() / 2);
      const delay = Math.max(backoff, outcome.retryAfterMs ?? 0);
      if (delay > MAX_DELAY) throw outcome.error;
      await this.o.sleep(delay);
    }
  }

  private async once(
    url: string,
    headers: Record<string, string>,
  ): Promise<{ data: unknown } | { error: SourceError; retry: boolean; retryAfterMs?: number }> {
    const { label } = this.o;
    let response: Response;
    let body: string;
    try {
      response = await this.o.fetch(url, { headers, signal: AbortSignal.timeout(this.o.timeoutMs) });
      body = await response.text();
    } catch (error) {
      // The original error can contain the URL, which contains keys, so it is not passed on.
      const timedOut = error instanceof Error && error.name === 'TimeoutError';
      return {
        retry: true,
        error: timedOut
          ? new SourceError('timeout', `${label} took too long to answer. Try again in a few minutes.`)
          : new SourceError('network', `Could not reach ${label}. Check your internet connection.`),
      };
    }
    const { status } = response;
    if (status === 401 || status === 403)
      return {
        retry: false,
        error: new SourceError('auth', `${label} rejected the API key. Check it in Settings.`),
      };
    if (status === 429) {
      const retryAfterMs = retryAfter(response.headers.get('retry-after'), this.o.now());
      return {
        retry: true,
        ...(retryAfterMs !== undefined && { retryAfterMs }),
        error: new SourceError(
          'rate_limit',
          `${label} request limit reached. Wait a while, then search again.`,
        ),
      };
    }
    if (status >= 500)
      return {
        retry: true,
        error: new SourceError(
          'bad_response',
          `${label} is having problems (error ${status}). Try again later.`,
        ),
      };
    if (!response.ok)
      return {
        retry: false,
        error: new SourceError('bad_response', `${label} refused the search (error ${status}).`),
      };
    try {
      return { data: JSON.parse(body) };
    } catch {
      return {
        retry: false,
        error: new SourceError('bad_response', `${label} sent an answer JobScout can't read.`),
      };
    }
  }

  private async waitForSlot(): Promise<void> {
    for (;;) {
      const now = this.o.now();
      while (this.sent.length > 0 && (this.sent[0] as number) <= now - 60_000) this.sent.shift();
      if (this.sent.length < this.o.perMinute) break;
      await this.o.sleep((this.sent[0] as number) + 60_000 - now);
    }
    this.sent.push(this.o.now());
  }
}

/** Retry-After is either seconds or a date. */
function retryAfter(header: string | null, now: number): number | undefined {
  if (!header) return undefined;
  const ms = /^\d+$/.test(header) ? Number(header) * 1000 : Date.parse(header) - now;
  return Number.isNaN(ms) ? undefined : Math.max(0, ms);
}
