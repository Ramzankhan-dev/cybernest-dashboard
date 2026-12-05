// App root: holds the signed-in session and switches between the login
// screen and the authenticated app shell. Global providers (theme) are
// applied in main.jsx.
//
// The session is kept in sessionStorage so a browser reload (Ctrl+R / F5)
// doesn't send the user back to the login page. It is cleared on sign-out
// and when the tab is closed.
import { useEffect, useRef, useState } from "react";
import { LoginScreen } from "./features/auth/Login";
import MainLayout from "./components/layout/MainLayout";
import { SESSION_STORAGE_KEY } from "./config/constants";
import { installAuthInterceptor, refreshAccessToken, revokeSession, setAuthHandlers } from "./services/apiClient";
import { getMyProfile } from "./features/profile/profileService";

// Every fetch() to the backend gets automatic token refresh / sign-out on 401.
installAuthInterceptor();

function isTokenExpired(token) {
  try {
    const payload = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return payload.exp ? payload.exp * 1000 <= Date.now() : false;
  } catch {
    return true;
  }
}

// Session length configured for the organization = lifetime of the access token.
function tokenLifetimeMs(token) {
  try {
    const payload = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    if (payload.exp && payload.iat) return (payload.exp - payload.iat) * 1000;
  } catch {
    // ignore
  }
  return 24 * 60 * 60 * 1000;
}

function loadSession() {
  try {
    const saved = JSON.parse(window.sessionStorage.getItem(SESSION_STORAGE_KEY));
    // An expired access token is fine as long as there is a refresh token —
    // it is renewed on the first API call / by the timer below.
    if (saved && saved.token && saved.user && (!isTokenExpired(saved.token) || saved.refreshToken)) return saved;
    window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // storage unavailable — fall back to a normal login
  }
  return null;
}

function saveSession(session) {
  try {
    if (session) window.sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
    else window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export default function App() {
  const [session] = useState(loadSession);
  const [token, setToken] = useState(session ? session.token : null);
  const [user, setUser] = useState(session ? session.user : null);
  const [refreshToken, setRefreshToken] = useState(session ? session.refreshToken : null);

  function handleLogin(newToken, newUser, newRefreshToken) {
    lastActivityRef.current = Date.now();
    // A fresh login always lands on the Dashboard, never on a page left in the URL / history.
    try { window.history.replaceState({ page: "overview" }, "", "#overview"); } catch { /* ignore */ }
    setToken(newToken);
    setUser(newUser);
    setRefreshToken(newRefreshToken);
    saveSession({ token: newToken, user: newUser, refreshToken: newRefreshToken });
  }

  // Latest values for the fetch interceptor (it lives outside React).
  const sessionRef = useRef({ token, user, refreshToken });
  sessionRef.current = { token, user, refreshToken };

  // Last time the user clicked / typed / scrolled — the session timeout is an
  // inactivity timeout, so only an active user's session is renewed.
  const lastActivityRef = useRef(Date.now());
  useEffect(() => {
    const mark = () => { lastActivityRef.current = Date.now(); };
    const events = ["mousedown", "keydown", "scroll", "touchstart"];
    events.forEach((ev) => window.addEventListener(ev, mark, { passive: true }));
    return () => events.forEach((ev) => window.removeEventListener(ev, mark));
  }, []);

  // Merge changes (e.g. a new profile picture) into the signed-in user and keep
  // the saved session in step, so a page reload doesn't bring the old data back.
  function handleUserUpdate(patch) {
    setUser((prev) => {
      const next = { ...prev, ...patch };
      sessionRef.current = { ...sessionRef.current, user: next };
      saveSession(sessionRef.current);
      return next;
    });
  }

  function handleLogout() {
    // Revoke the refresh token on the server so it can't be reused.
    revokeSession(sessionRef.current.refreshToken);
    setToken(null);
    setUser(null);
    setRefreshToken(null);
    saveSession(null);
  }

  useEffect(() => {
    setAuthHandlers({
      getRefreshToken: () => sessionRef.current.refreshToken,
      canRefresh: () => {
        const t = sessionRef.current.token;
        return !!t && Date.now() - lastActivityRef.current < tokenLifetimeMs(t);
      },
      onTokenRefreshed: (newToken) => {
        setToken(newToken);
        saveSession({ ...sessionRef.current, token: newToken });
        sessionRef.current = { ...sessionRef.current, token: newToken };
      },
      onSessionExpired: () => {
        if (sessionRef.current.token) handleLogout();
      },
    });
    return () => setAuthHandlers(null);
  }, []);

  // When the access token expires (Settings → Security → Session timeout), try
  // the refresh token once; if the server refuses (account / organization /
  // department disabled, session revoked), sign out.
  useEffect(() => {
    if (!token) return undefined;
    let busy = false;
    async function check() {
      if (busy || !isTokenExpired(token)) return;
      busy = true;
      const renewed = await refreshAccessToken();
      busy = false;
      if (!renewed) handleLogout();
    }
    check();
    const timer = setInterval(check, 15000);
    return () => clearInterval(timer);
  }, [token]);

  // Sessions saved before profile pictures existed have no avatar in them,
  // so fetch the current one once per session.
  useEffect(() => {
    if (!token) return undefined;
    let cancelled = false;
    getMyProfile(token)
      .then((me) => { if (!cancelled && (me.avatar_url || null) !== (user && user.avatar_url || null)) handleUserUpdate({ avatar_url: me.avatar_url || null }); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [token]);

  if (!token) {
    return <LoginScreen onLogin={handleLogin} />;
  }

  return <MainLayout token={token} user={user} onLogout={handleLogout} onUserUpdate={handleUserUpdate} />;
}
