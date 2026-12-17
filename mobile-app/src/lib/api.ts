import { fetch as tauriFetch } from "@tauri-apps/plugin-http";
import { API_BASE_URL, NGROK_HEADERS } from "@/config/env";
import type { Tokens } from "@/types/api";

const STORAGE_ACCESS = "kama_access_token";
const STORAGE_REFRESH = "kama_refresh_token";
const STORAGE_BASE_URL = "kama_api_base_url";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export function getApiBaseUrl(): string {
  const override = localStorage.getItem(STORAGE_BASE_URL)?.trim();
  return (override || API_BASE_URL).replace(/\/+$/, "");
}

export function setApiBaseUrlOverride(url: string | null) {
  if (!url || !url.trim()) {
    localStorage.removeItem(STORAGE_BASE_URL);
  } else {
    localStorage.setItem(STORAGE_BASE_URL, url.trim().replace(/\/+$/, ""));
  }
}

export function getStoredTokens(): {
  accessToken: string | null;
  refreshToken: string | null;
} {
  return {
    accessToken: localStorage.getItem(STORAGE_ACCESS),
    refreshToken: localStorage.getItem(STORAGE_REFRESH),
  };
}

export function storeTokens(tokens: Pick<Tokens, "access_token" | "refresh_token">) {
  localStorage.setItem(STORAGE_ACCESS, tokens.access_token);
  if (tokens.refresh_token) {
    localStorage.setItem(STORAGE_REFRESH, tokens.refresh_token);
  }
}

export function clearStoredTokens() {
  localStorage.removeItem(STORAGE_ACCESS);
  localStorage.removeItem(STORAGE_REFRESH);
}

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

async function transportFetch(
  input: string,
  init: RequestInit
): Promise<Response> {
  if (isTauriRuntime()) {
    return tauriFetch(input, init);
  }
  return window.fetch(input, init);
}

async function parseErrorMessage(res: Response): Promise<string> {
  const text = await res.text();
  if (!text) return `Request failed (${res.status})`;
  try {
    const json = JSON.parse(text) as {
      detail?: string | Array<{ msg?: string; loc?: unknown[] }>;
    };
    if (typeof json.detail === "string") return json.detail;
    if (Array.isArray(json.detail) && json.detail.length > 0) {
      return json.detail
        .map((e) => e.msg || "Invalid input")
        .join("; ");
    }
  } catch {
    // Not JSON
  }
  return text.slice(0, 200);
}

let refreshPromise: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    const { refreshToken } = getStoredTokens();
    if (!refreshToken) return null;

    try {
      const res = await transportFetch(`${getApiBaseUrl()}/auth/refresh`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Client-Type": "mobile",
          ...NGROK_HEADERS,
        },
        body: JSON.stringify({ refresh_token: refreshToken }),
      });

      if (!res.ok) {
        clearStoredTokens();
        return null;
      }

      const data = (await res.json()) as Tokens;
      storeTokens(data);
      return data.access_token;
    } catch {
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

export interface ApiRequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  idempotencyKey?: string;
  skipAuth?: boolean;
  headers?: Record<string, string>;
}

export async function apiRequest<T>(
  path: string,
  options: ApiRequestOptions = {}
): Promise<T> {
  const {
    method = "GET",
    body,
    idempotencyKey,
    skipAuth = false,
    headers = {},
  } = options;

  const { accessToken } = getStoredTokens();
  const buildHeaders = (token: string | null): Record<string, string> => {
    const h: Record<string, string> = {
      "X-Client-Type": "mobile",
      ...NGROK_HEADERS,
      ...headers,
    };
    if (body !== undefined && !(body instanceof FormData)) {
      h["Content-Type"] = "application/json";
    }
    if (!skipAuth && token) {
      h["Authorization"] = `Bearer ${token}`;
    }
    if (idempotencyKey) {
      h["Idempotency-Key"] = idempotencyKey;
    }
    return h;
  };

  const payload =
    body === undefined
      ? undefined
      : body instanceof FormData
        ? body
        : JSON.stringify(body);

  const url = `${getApiBaseUrl()}${path}`;
  let res = await transportFetch(url, {
    method,
    headers: buildHeaders(accessToken),
    body: payload,
  });

  if (res.status === 401 && !skipAuth) {
    const newToken = await refreshAccessToken();
    if (newToken) {
      res = await transportFetch(url, {
        method,
        headers: buildHeaders(newToken),
        body: payload,
      });
    }
  }

  if (!res.ok) {
    throw new ApiError(res.status, await parseErrorMessage(res));
  }

  if (res.status === 204) {
    return undefined as T;
  }

  return (await res.json()) as T;
}

export async function apiDownloadText(path: string): Promise<Response> {
  const { accessToken } = getStoredTokens();
  const headers: Record<string, string> = {
    "X-Client-Type": "mobile",
    ...NGROK_HEADERS,
  };
  if (accessToken) {
    headers["Authorization"] = `Bearer ${accessToken}`;
  }
  const res = await transportFetch(`${getApiBaseUrl()}${path}`, {
    method: "GET",
    headers,
  });
  if (!res.ok) {
    throw new ApiError(res.status, await parseErrorMessage(res));
  }
  return res;
}

export function newIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}
