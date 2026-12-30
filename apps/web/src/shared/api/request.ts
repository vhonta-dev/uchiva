import {
  appSessionsEnabled,
  renewWebSession,
  webSignedOut,
} from "./web-session";

export type ApiErrorParams = Record<string, string | number>;

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
    readonly messageKey?: string,
    readonly params?: ApiErrorParams,
  ) {
    super(message);
  }
}

async function requestResponse(
  path: string,
  options: {
    signal?: AbortSignal;
    body?: object;
    method?: "POST" | "DELETE";
    photo?: Blob;
    firebaseProof?: string;
    cache?: RequestCache;
  } = {},
) {
  const optionsForFetch: RequestInit = {
    redirect: "manual",
    ...(options.cache && { cache: options.cache }),
    ...(options.signal && { signal: options.signal }),
    ...(options.photo && {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream" },
      body: options.photo,
    }),
    ...(options.method &&
      !options.body &&
      !options.photo && { method: options.method }),
    ...(options.body && {
      method: options.method ?? "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(options.body),
    }),
  };
  if (options.firebaseProof) {
    optionsForFetch.headers = {
      ...optionsForFetch.headers,
      Authorization: `Bearer ${options.firebaseProof}`,
    };
  }
  const send = () =>
    fetch(`/api/${path}`, optionsForFetch).catch((error: unknown) => {
      if (options.signal?.aborted) throw error;
      throw new ApiError(
        "Could not reach the server. Try again.",
        0,
        "NETWORK_ERROR",
      );
    });
  if (!options.firebaseProof && webSignedOut())
    throw new ApiError(
      "Sign in to continue.",
      401,
      "APPLICATION_SESSION_REQUIRED",
    );
  let response = await send();

  if (
    !options.firebaseProof &&
    appSessionsEnabled() &&
    !path.startsWith("session/") &&
    response.status === 401
  ) {
    const rejection = await response
      .clone()
      .json()
      .catch(() => null);
    if (rejection?.code === "APPLICATION_SESSION_REQUIRED") {
      const renewed = await renewWebSession().catch(() => {
        throw new ApiError(
          "Could not renew your session. Try again.",
          0,
          "SESSION_RENEWAL_FAILED",
        );
      });
      if (webSignedOut())
        throw new ApiError(
          "Sign in to continue.",
          401,
          "APPLICATION_SESSION_REQUIRED",
        );
      if (renewed?.ok) response = await send();
      else if (renewed && renewed.status !== 401) {
        throw new ApiError(
          "Could not renew your session. Try again.",
          renewed.status,
          "SESSION_RENEWAL_FAILED",
        );
      }
    }
  }
  if (response.type === "opaqueredirect") {
    throw new ApiError(
      "Sign in again to continue.",
      401,
      "SIGN_IN_AGAIN_REQUIRED",
    );
  }
  if (!response.ok) {
    const body: {
      message?: string;
      code?: string;
      messageKey?: string;
      params?: ApiErrorParams;
    } | null = await response.json().catch(() => null);
    throw new ApiError(
      body?.message ?? "The request failed. Try again.",
      response.status,
      body?.code,
      body?.messageKey,
      body?.params,
    );
  }
  return response;
}

export async function requestBlob(path: string, signal: AbortSignal) {
  const response = await requestResponse(path, { signal, cache: "no-store" });
  if (!response.headers.get("content-type")?.startsWith("image/")) {
    throw new ApiError(
      "The photo is unavailable.",
      response.status,
      "AVATAR_NOT_FOUND",
    );
  }
  return response.blob();
}

export async function request<T>(
  path: string,
  options?: Parameters<typeof requestResponse>[1],
): Promise<T> {
  const response = await requestResponse(path, options);
  if (response.status === 204) return undefined as T;
  if (!response.headers.get("content-type")?.includes("application/json")) {
    throw new ApiError(
      "The server returned an unexpected response. Try again.",
      response.status,
      "UNEXPECTED_RESPONSE",
    );
  }
  return response.json();
}
