// Shared API client pieces used by every feature service.
// Backend's live URL on Render
export const BASE_URL = "https://cybernest-backend-ar04.onrender.com";

export function authHeaders(token) {
  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${token}`,
  };
}

// ---------------------------------------------------------------------------
// Session handling for every API call (no changes needed in feature services).
//
// When the backend answers 401 (access token expired / revoked) for a request
// that carried a Bearer token, the refresh token is used ONCE to get a new
// access token and the request is retried — but only if the user was active
// within the session timeout. Otherwise (or if the server refuses) the session
// has ended and the app signs the user out instead of showing broken pages.
// ---------------------------------------------------------------------------

const AUTH_PATHS = /\/api\/auth\/(login|refresh|logout|forgot-password|verify-otp|reset-password|employee-)/;
let handlers = null; // { getRefreshToken, canRefresh, onTokenRefreshed, onSessionExpired }
let refreshInFlight = null;
let originalFetch = null;

// Calls /api/auth/refresh. Concurrent 401s share one refresh request.
export function refreshAccessToken() {
  if (!handlers) return Promise.resolve(null);
  if (refreshInFlight) return refreshInFlight;
  // Session timeout (Settings → Security) is an inactivity timeout: an idle
  // session is not renewed, the user has to sign in again.
  if (handlers.canRefresh && !handlers.canRefresh()) return Promise.resolve(null);
  const refreshToken = handlers.getRefreshToken();
  if (!refreshToken) return Promise.resolve(null);
  const doFetch = originalFetch || window.fetch.bind(window);
  refreshInFlight = doFetch(`${BASE_URL}/api/auth/refresh`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refreshToken }),
  })
    .then(async (res) => {
      if (!res.ok) return null;
      const data = await res.json();
      if (!data.token) return null;
      handlers && handlers.onTokenRefreshed(data.token);
      return data.token;
    })
    .catch(() => null)
    .finally(() => { refreshInFlight = null; });
  return refreshInFlight;
}

// Tells the server to revoke the refresh token (sign-out). Best-effort.
export function revokeSession(refreshToken) {
  if (!refreshToken) return Promise.resolve();
  const doFetch = originalFetch || window.fetch.bind(window);
  return doFetch(`${BASE_URL}/api/auth/logout`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refreshToken }),
  }).catch(() => {});
}

export function setAuthHandlers(next) {
  handlers = next;
}

export function installAuthInterceptor() {
  if (originalFetch || typeof window === "undefined") return;
  originalFetch = window.fetch.bind(window);

  window.fetch = async (input, init = {}) => {
    const url = typeof input === "string" ? input : input && input.url ? input.url : String(input);
    const response = await originalFetch(input, init);
    if (response.status !== 401 || !handlers || !url.startsWith(BASE_URL) || AUTH_PATHS.test(url)) return response;

    const headers = new Headers(init.headers || (typeof input !== "string" && input.headers) || {});
    if (!headers.get("Authorization")) return response; // not an authenticated call

    const newToken = await refreshAccessToken();
    if (!newToken) {
      handlers && handlers.onSessionExpired();
      return response;
    }
    headers.set("Authorization", `Bearer ${newToken}`);
    const retry = await originalFetch(typeof input === "string" ? input : url, { ...init, headers });
    if (retry.status === 401) handlers && handlers.onSessionExpired();
    return retry;
  };
}
