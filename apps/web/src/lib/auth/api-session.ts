/**
 * The web app's session on top of the API's tokens. Runs on the web server
 * only, middleware included, so it uses plain `fetch`.
 */

const API_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api/v1";

/** Long enough for an API that has to wake up first (Render's free plan). */
const LOGIN_TIMEOUT_MS = 45_000;
/** Short, because a page waits for it. A failed renewal is tried again later. */
const RENEWAL_TIMEOUT_MS = 5_000;
/** Longer than the minute that the browser keeps a token (see api-client.ts). */
const RENEW_BEFORE_MS = 2 * 60_000;

/** Kept in the encrypted session cookie. Only `accessToken` and `role` reach the browser. */
export interface ApiSession {
  accessToken: string;
  /** Missing in sessions that started before renewal existed. */
  refreshToken?: string;
  role?: string;
}

export type LoginFailure =
  "invalid" | "disabled" | "too_many_attempts" | "unreachable";

export type LoginResult =
  | { failure: LoginFailure }
  | {
      failure?: undefined;
      user: ApiSession & { id: string; name?: string; email?: string };
    };

interface Tokens {
  accessToken: string;
  refreshToken?: string;
}

interface ApiAnswer<T> {
  /** 0 when the API could not be reached. */
  status: number;
  data?: T;
  error?: string;
}

async function callApi<T>(
  path: string,
  {
    body,
    accessToken,
    timeoutMs,
  }: { body?: object; accessToken?: string; timeoutMs: number },
): Promise<ApiAnswer<T>> {
  try {
    const response = await fetch(`${API_URL}${path}`, {
      method: body ? "POST" : "GET",
      headers: {
        "Content-Type": "application/json",
        ...(accessToken && { Authorization: `Bearer ${accessToken}` }),
      },
      body: body && JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
    const answer = await response.json().catch(() => ({}));
    return { status: response.status, data: answer.data, error: answer.error };
  } catch {
    return { status: 0 };
  }
}

/** Reads what the API wrote into a token. The API is the one that verifies it. */
function readToken(token: string): { exp?: number; role?: string } {
  try {
    const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(payload));
  } catch {
    return {};
  }
}

function expiresAt(accessToken: string): number {
  return (readToken(accessToken).exp ?? 0) * 1000;
}

export async function logIn(
  email: string,
  password: string,
): Promise<LoginResult> {
  const login = await callApi<Tokens>("/auth/login", {
    body: { email, password },
    timeoutMs: LOGIN_TIMEOUT_MS,
  });
  if (login.status === 401) {
    const disabled = login.error === "Account disabled";
    return { failure: disabled ? "disabled" : "invalid" };
  }
  if (login.status === 429) return { failure: "too_many_attempts" };
  if (!login.data?.accessToken) return { failure: "unreachable" };

  const { accessToken, refreshToken } = login.data;
  const profile = await callApi<{
    id: string;
    name?: string;
    email?: string;
    role?: string;
  }>("/auth/me", { accessToken, timeoutMs: RENEWAL_TIMEOUT_MS });
  if (!profile.data?.id) return { failure: "unreachable" };

  const { id, name, role } = profile.data;
  return {
    user: {
      id,
      name,
      role,
      email: profile.data.email ?? email,
      accessToken,
      refreshToken,
    },
  };
}

/**
 * The session with a token that is good for a few more minutes, or null when
 * the person has to sign in again. While the API can't be reached the session
 * stays as it is, so an API restart signs nobody out.
 */
export async function renewIfDue<T extends Partial<ApiSession>>(
  session: T,
  now = Date.now(),
): Promise<T | null> {
  const { accessToken, refreshToken } = session;
  if (!accessToken) return null;
  if (expiresAt(accessToken) - now > RENEW_BEFORE_MS) return session;
  if (!refreshToken) return expiresAt(accessToken) > now ? session : null;

  const { status, data } = await callApi<Tokens>("/auth/refresh", {
    body: { refreshToken },
    timeoutMs: RENEWAL_TIMEOUT_MS,
  });
  if (status === 401) return null;
  if (!data?.accessToken) return session;
  return {
    ...session,
    accessToken: data.accessToken,
    refreshToken: data.refreshToken ?? refreshToken,
    role: readToken(data.accessToken).role ?? session.role,
  };
}

export interface LinkedInAccount {
  providerAccountId: string;
  access_token?: string;
  expires_at?: number;
}

/** Stores a LinkedIn connection for the signed-in person. */
export async function connectLinkedIn(
  session: Partial<ApiSession>,
  account: LinkedInAccount,
): Promise<boolean> {
  const { status } = await callApi("/auth/oauth-connect", {
    accessToken: session.accessToken,
    body: {
      provider: "linkedin",
      providerAccountId: account.providerAccountId,
      accessToken: account.access_token,
      expiresAt: account.expires_at,
    },
    timeoutMs: LOGIN_TIMEOUT_MS,
  });
  return status >= 200 && status < 300;
}
