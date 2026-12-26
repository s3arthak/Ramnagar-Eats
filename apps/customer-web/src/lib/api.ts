export const API_BASE = import.meta.env.VITE_API_URL ?? (import.meta.env.PROD ? "https://ramnagar-eats-api.onrender.com/api/v1" : "http://localhost:5000/api/v1");
const TOKEN_KEY = "customer-token";

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

let unauthorizedHandler: (() => void) | null = null;

/** Register a callback that clears local session state after a 401 response. */
export function setUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler;
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  token?: string | null;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const token = options.token === undefined ? getToken() : options.token;
  if (token) headers.Authorization = `Bearer ${token}`;

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method: options.method ?? "GET",
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new ApiError("Could not reach the server. Check your connection.", 0, "NETWORK_ERROR");
  }

  if (response.status === 204) return undefined as T;
  let data: any = null;
  try {
    data = await response.json();
  } catch {
    /* empty body */
  }
  if (!response.ok) {
    if (response.status === 401 && token) {
      unauthorizedHandler?.();
    }
    throw new ApiError(data?.message ?? "Something went wrong", response.status, data?.code);
  }
  return data as T;
}

export const api = {
  get: <T>(path: string, token?: string | null) => request<T>(path, { token }),
  post: <T>(path: string, body?: unknown, token?: string | null) => request<T>(path, { method: "POST", body, token }),
  put: <T>(path: string, body?: unknown, token?: string | null) => request<T>(path, { method: "PUT", body, token }),
  patch: <T>(path: string, body?: unknown, token?: string | null) => request<T>(path, { method: "PATCH", body, token }),
  delete: <T>(path: string, body?: unknown, token?: string | null) => request<T>(path, { method: "DELETE", body, token }),
  /** Multipart upload — body is a FormData object, sent without a JSON content-type. */
  upload: async <T>(path: string, form: FormData, token?: string | null): Promise<T> => {
    const headers: Record<string, string> = {};
    const resolvedToken = token === undefined ? getToken() : token;
    if (resolvedToken) headers.Authorization = `Bearer ${resolvedToken}`;
    let response: Response;
    try {
      response = await fetch(`${API_BASE}${path}`, { method: "POST", headers, body: form });
    } catch {
      throw new ApiError("Could not reach the server. Check your connection.", 0, "NETWORK_ERROR");
    }
    let data: any = null;
    try {
      data = await response.json();
    } catch {
      /* empty body */
    }
    if (!response.ok) throw new ApiError(data?.message ?? "Upload failed", response.status, data?.code);
    return data as T;
  },
};
