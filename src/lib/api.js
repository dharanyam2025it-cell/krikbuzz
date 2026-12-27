const TOKEN_KEY = 'krikbuzz_token';
const USER_KEY = 'krikbuzz_user';

export function getStoredAuth() {
  try {
    const token = localStorage.getItem(TOKEN_KEY);
    const userRaw = localStorage.getItem(USER_KEY);
    return {
      token: token || null,
      user: userRaw ? JSON.parse(userRaw) : null,
    };
  } catch {
    return { token: null, user: null };
  }
}

export function setStoredAuth(token, user) {
  try {
    if (token && user) {
      localStorage.setItem(TOKEN_KEY, token);
      localStorage.setItem(USER_KEY, JSON.stringify(user));
    } else {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
    }
  } catch {
    // Ignore storage quota issues
  }
}

export class ApiError extends Error {
  constructor(message, status, data) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

async function request(path, { method = 'GET', body, token } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(path, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const rawErr = data?.error;
    const errorMsg =
      typeof rawErr === 'string'
        ? rawErr
        : typeof rawErr?.message === 'string'
          ? rawErr.message
          : rawErr && typeof rawErr === 'object'
            ? JSON.stringify(rawErr)
            : typeof data?.message === 'string'
              ? data.message
              : res.status >= 500
                ? `Cannot reach API server (${res.status}). Start the backend with "npm start" (http://localhost:3000) or run "npm run dev:server".`
                : `Request failed (${res.status})`;
    throw new ApiError(errorMsg, res.status, data);
  }
  return data;
}

export const api = {
  health: () => request('/api/health'),
  signup: (payload) => request('/api/auth/signup', { method: 'POST', body: payload }),
  login: (payload) => request('/api/auth/login', { method: 'POST', body: payload }),
  me: (token) => request('/api/auth/me', { token }),
  listMatches: () => request('/api/matches'),
  getMatch: (matchId) => request(`/api/matches/${encodeURIComponent(matchId)}`),
  getBallsSince: (matchId, since = 0) =>
    request(`/api/matches/${encodeURIComponent(matchId)}/balls?since=${encodeURIComponent(since)}`),
  getSummaries: (matchId) => request(`/api/matches/${encodeURIComponent(matchId)}/summaries`),
  simulate: (matchId, token, payload = {}) =>
    request(`/api/matches/${encodeURIComponent(matchId)}/simulate`, {
      method: 'POST',
      token,
      body: payload,
    }),
  submitPrediction: (matchId, token, payload) =>
    request(`/api/matches/${encodeURIComponent(matchId)}/predictions`, {
      method: 'POST',
      token,
      body: payload,
    }),
  getMyPredictions: (matchId, token) =>
    request(`/api/matches/${encodeURIComponent(matchId)}/predictions/me`, { token }),
  getLeaderboard: (matchId) => request(`/api/matches/${encodeURIComponent(matchId)}/leaderboard`),
  getChat: (matchId, limit = 50) =>
    request(`/api/matches/${encodeURIComponent(matchId)}/chat?limit=${encodeURIComponent(limit)}`),
  sendChat: (matchId, token, text) =>
    request(`/api/matches/${encodeURIComponent(matchId)}/chat`, {
      method: 'POST',
      token,
      body: { text },
    }),
  askMatch: (matchId, question) =>
    request(`/api/matches/${encodeURIComponent(matchId)}/ask`, {
      method: 'POST',
      body: { question },
    }),
};
