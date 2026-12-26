import axios from "axios";
import { getSession } from "next-auth/react";

const apiClient = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api/v1",
  headers: {
    "Content-Type": "application/json",
  },
});

/**
 * Reading the session is a request of its own, so its token is shared by all
 * API calls for a minute. The server renews a token two minutes before it
 * expires, so a shared one is always still valid.
 */
const TOKEN_CACHE_MS = 60_000;
let cachedToken: Promise<string | null> | null = null;
let cachedUntil = 0;

function getAccessToken(): Promise<string | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  if (!cachedToken || Date.now() > cachedUntil) {
    cachedUntil = Date.now() + TOKEN_CACHE_MS;
    cachedToken = getSession().then((session) => {
      if (!session) cachedToken = null;
      return session?.accessToken ?? null;
    });
  }
  return cachedToken;
}

function goToLogin() {
  const { pathname, search } = window.location;
  const params = new URLSearchParams({
    reason: "expired",
    callbackUrl: `${pathname}${search}`,
  });
  window.location.assign(`/login?${params}`);
}

apiClient.interceptors.request.use(async (config) => {
  const token = await getAccessToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response.data,
  async (error) => {
    const request = error.config;
    if (error.response?.status !== 401 || typeof window === "undefined") {
      return Promise.reject(error);
    }

    // The session may have a newer token than the one that was refused.
    if (!request._retried) {
      cachedToken = null;
      if (await getAccessToken()) {
        request._retried = true;
        return apiClient(request);
      }
    }
    goToLogin();
    return Promise.reject(error);
  },
);

export default apiClient;
