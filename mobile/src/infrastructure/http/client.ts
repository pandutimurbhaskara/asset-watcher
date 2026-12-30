export class ApiError extends Error {
  readonly status: number | null;
  readonly detail: string;
  readonly isNetworkError: boolean;
  readonly isConflict: boolean;

  constructor(params: {
    status: number | null;
    detail: string;
    isNetworkError?: boolean;
  }) {
    super(params.detail);
    this.name = "ApiError";
    this.status = params.status;
    this.detail = params.detail;
    this.isNetworkError = Boolean(params.isNetworkError);
    this.isConflict = params.status === 409;
  }
}

async function extractErrorDetail(response: Response): Promise<string> {
  const fallback = `Request failed (HTTP ${response.status})`;
  let text = "";
  try {
    text = await response.text();
  } catch {
    return fallback;
  }
  if (!text.trim()) {
    return fallback;
  }
  try {
    const parsed: unknown = JSON.parse(text);
    if (parsed && typeof parsed === "object" && "detail" in parsed) {
      const detail = (parsed as { detail: unknown }).detail;
      if (typeof detail === "string" && detail.trim()) {
        return detail.trim();
      }
      if (Array.isArray(detail) && detail.length > 0) {
        const first = detail[0];
        if (first && typeof first === "object" && "msg" in first) {
          const msg = (first as { msg: unknown }).msg;
          if (typeof msg === "string" && msg.trim()) {
            return msg.trim();
          }
        }
      }
    }
  } catch {
    return text.trim();
  }
  return fallback;
}

export const DEFAULT_HTTP_TIMEOUT_MS = 45_000;

export class HttpClient {
  private readonly baseUrl: string;
  readonly defaultTimeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(
    baseUrl: string,
    timeoutMs: number = DEFAULT_HTTP_TIMEOUT_MS,
    fetchImpl: typeof fetch = (input, init) => globalThis.fetch(input, init),
  ) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
    this.defaultTimeoutMs = timeoutMs;
    this.fetchImpl = fetchImpl;
  }

  async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const normalizedPath = path.startsWith("/") ? path : `/${path}`;
    const url = `${this.baseUrl}${normalizedPath}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.defaultTimeoutMs);

    const headers: Record<string, string> = {
      Accept: "application/json",
    };
    if (init.body !== undefined) {
      headers["Content-Type"] = "application/json";
    }
    if (init.headers && !(init.headers instanceof Headers) && !Array.isArray(init.headers)) {
      Object.assign(headers, init.headers);
    }

    let response: Response;
    const doFetch = this.fetchImpl;
    try {
      response = await doFetch(url, {
        ...init,
        headers,
        signal: controller.signal,
      });
    } catch (error) {
      const isAbort =
        error instanceof Error &&
        (error.name === "AbortError" || error.message.toLowerCase().includes("abort"));
      throw new ApiError({
        status: null,
        detail: isAbort
          ? "Request timed out. Check that the backend server is running."
          : "Could not reach the backend server. Check your connection.",
        isNetworkError: true,
      });
    } finally {
      clearTimeout(timer);
    }

    if (!response.ok) {
      const detail = await extractErrorDetail(response);
      throw new ApiError({ status: response.status, detail });
    }

    if (response.status === 204) {
      return undefined as T;
    }

    try {
      return (await response.json()) as T;
    } catch {
      throw new ApiError({
        status: response.status,
        detail: "Backend returned an invalid JSON response.",
      });
    }
  }
}
