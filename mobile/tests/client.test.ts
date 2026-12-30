import { describe, expect, it } from "vitest";

import { ApiError, HttpClient } from "../src/infrastructure/http/client";
import { resolveApiBaseUrl } from "../src/infrastructure/http/config";

describe("resolveApiBaseUrl", () => {
  it("prefers env URL and strips trailing slashes", () => {
    expect(resolveApiBaseUrl("http://192.168.1.50:8000///", "ios")).toBe(
      "http://192.168.1.50:8000",
    );
  });

  it("defaults to 10.0.2.2 on android and 127.0.0.1 elsewhere", () => {
    expect(resolveApiBaseUrl(undefined, "android")).toBe("http://10.0.2.2:8000");
    expect(resolveApiBaseUrl("   ", "ios")).toBe("http://127.0.0.1:8000");
    expect(resolveApiBaseUrl(undefined, "web")).toBe("http://127.0.0.1:8000");
  });
});

describe("HttpClient", () => {
  it("parses JSON response and handles 204 No Content", async () => {
    const stubFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.endsWith("/delete-me")) {
        return new Response(null, { status: 204 });
      }
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    };

    const client = new HttpClient("http://api.local/", 5000, stubFetch);
    await expect(client.request<{ ok: boolean }>("/health")).resolves.toEqual({ ok: true });
    await expect(client.request<void>("/delete-me", { method: "DELETE" })).resolves.toBeUndefined();
  });

  it("extracts FastAPI detail string and 422 detail arrays into ApiError", async () => {
    const stubFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.endsWith("/conflict")) {
        return new Response(JSON.stringify({ detail: "Watchlist was modified" }), {
          status: 409,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(
        JSON.stringify({ detail: [{ msg: "String should have at least 1 character" }] }),
        { status: 422, headers: { "Content-Type": "application/json" } },
      );
    };

    const client = new HttpClient("http://api.local", 5000, stubFetch);

    try {
      await client.request("/conflict", { method: "PUT" });
      expect.fail("expected ApiError");
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      const apiErr = err as ApiError;
      expect(apiErr.status).toBe(409);
      expect(apiErr.isConflict).toBe(true);
      expect(apiErr.isNetworkError).toBe(false);
      expect(apiErr.detail).toBe("Watchlist was modified");
    }

    try {
      await client.request("/validate", { method: "POST" });
      expect.fail("expected ApiError");
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      const apiErr = err as ApiError;
      expect(apiErr.status).toBe(422);
      expect(apiErr.detail).toContain("at least 1 character");
    }
  });

  it("wraps network failures and timeouts as ApiError with isNetworkError=true", async () => {
    const failingFetch: typeof fetch = async () => {
      throw new TypeError("Network request failed");
    };
    const client = new HttpClient("http://api.local", 5000, failingFetch);

    try {
      await client.request("/watchlists");
      expect.fail("expected ApiError");
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      const apiErr = err as ApiError;
      expect(apiErr.status).toBeNull();
      expect(apiErr.isNetworkError).toBe(true);
      expect(apiErr.isConflict).toBe(false);
    }

    const slowFetch: typeof fetch = async (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(new DOMException("Aborted", "AbortError"));
        });
      });
    const timeoutClient = new HttpClient("http://api.local", 15, slowFetch);

    try {
      await timeoutClient.request("/watchlists");
      expect.fail("expected timeout ApiError");
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      const apiErr = err as ApiError;
      expect(apiErr.isNetworkError).toBe(true);
      expect(apiErr.detail.toLowerCase()).toContain("timed out");
    }
  });

  it("invokes fetch without binding HttpClient as this (prevents browser Illegal invocation)", async () => {
    let observedThis: unknown = "unset";
    function strictBrowserFetch(this: unknown): Promise<Response> {
      observedThis = this;
      if (this instanceof HttpClient) {
        throw new TypeError("Failed to execute 'fetch' on 'Window': Illegal invocation");
      }
      return Promise.resolve(
        new Response(JSON.stringify({ status: "ok" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    }

    const client = new HttpClient("http://api.local", undefined, strictBrowserFetch);
    await expect(client.request<{ status: string }>("/health")).resolves.toEqual({ status: "ok" });
    expect(observedThis).not.toBeInstanceOf(HttpClient);
  });

  it("uses a default timeout >= 45s so backend partial-data timeouts complete cleanly", () => {
    const client = new HttpClient("http://api.local");
    expect(client.defaultTimeoutMs).toBeGreaterThanOrEqual(45_000);
  });
});
