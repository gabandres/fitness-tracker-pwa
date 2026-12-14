import { isRetryableStatus, retryDelayMs, type CloudExportErrorCode } from "../_core/cloud-export";

/**
 * The network seam of the scheduled cloud export. Everything that talks to a
 * provider takes these, so the specs drive it with a fake `fetch` and a
 * `sleep` that records instead of waiting.
 */
export interface HttpDeps {
  fetch: typeof fetch;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
}

export const realHttp: HttpDeps = {
  fetch: (...args) => fetch(...args),
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  now: () => Date.now(),
};

/**
 * A failure the run records. `code` is all that is ever stored or logged:
 * never a provider's message, a URL, a path or a file name.
 */
export class CloudExportError extends Error {
  constructor(
    readonly code: CloudExportErrorCode,
    readonly status?: number,
  ) {
    super(code);
    this.name = "CloudExportError";
  }
}

export function errorCodeOf(e: unknown): CloudExportErrorCode {
  return e instanceof CloudExportError ? e.code : "internal";
}

/** A final (non-retried, or retries exhausted) HTTP status as a code. */
export function codeForStatus(status: number): CloudExportErrorCode {
  if (status === 401 || status === 403) return "forbidden";
  if (status === 404) return "not-found";
  if (status === 429) return "rate-limited";
  if (status === 507) return "quota-exceeded";
  if (status >= 500) return "provider-unavailable";
  return "bad-request";
}

/**
 * One request with the in-run retry policy (`retryDelayMs` in core):
 * 429 / 5xx / a network error are retried after 1 s, 4 s, 16 s, or after the
 * server's Retry-After when it sends one (up to a minute; longer, and the run
 * fails and the next hourly tick tries again). Anything else is returned to
 * the caller as is.
 */
export async function requestWithRetry(deps: HttpDeps, url: string, init: RequestInit): Promise<Response> {
  for (let retry = 0; ; retry++) {
    let res: Response;
    try {
      res = await deps.fetch(url, init);
    } catch {
      const wait = retryDelayMs(retry);
      if (wait == null) throw new CloudExportError("network");
      await deps.sleep(wait);
      continue;
    }
    if (!isRetryableStatus(res.status)) return res;
    const wait = retryDelayMs(retry, res.headers.get("retry-after"), deps.now());
    if (wait == null) throw new CloudExportError(codeForStatus(res.status), res.status);
    await res.arrayBuffer().catch(() => undefined);
    await deps.sleep(wait);
  }
}
