import NextAuth, { type NextAuthConfig } from "next-auth";
import { getToken } from "next-auth/jwt";
import { NextRequest } from "next/server";
import { connectLinkedIn, logIn, renewIfDue } from "./src/lib/auth/api-session";
import "./auth";

jest.mock("next-auth", () => ({
  __esModule: true,
  default: jest.fn(() => ({})),
  CredentialsSignin: class extends Error {},
}));
jest.mock("next-auth/jwt", () => ({ getToken: jest.fn() }));
jest.mock("next-auth/providers/credentials", () => ({
  __esModule: true,
  default: (options: object) => options,
}));
jest.mock("next-auth/providers/linkedin", () => ({
  __esModule: true,
  default: (options: object) => options,
}));
jest.mock("next/headers", () => ({ headers: async () => new Headers() }));
jest.mock("./src/lib/auth/api-session");

// The options that auth.ts hands to the library.
const config = jest.mocked(NextAuth).mock.calls[0][0] as NextAuthConfig;
const callbacks = config.callbacks!;
type JwtArgs = Parameters<NonNullable<typeof callbacks.jwt>>[0];
const jwt = (args: Partial<JwtArgs>) => callbacks.jwt!(args as JwtArgs);

const SESSION = { sub: "1", accessToken: "a", refreshToken: "r" };
const LINKEDIN = {
  provider: "linkedin",
  providerAccountId: "li-1",
  type: "oidc",
} as const;

beforeEach(() => {
  jest.mocked(renewIfDue).mockImplementation(async (session) => session);
  jest.mocked(connectLinkedIn).mockResolvedValue(true);
  jest.mocked(getToken).mockResolvedValue(null);
});
afterEach(() => jest.clearAllMocks());

describe("signing in", () => {
  const [credentials] = config.providers as unknown as Array<{
    authorize(input: object): Promise<unknown>;
  }>;

  it("tells the login page why it failed", async () => {
    jest.mocked(logIn).mockResolvedValue({ failure: "disabled" });

    await expect(
      credentials.authorize({ email: "a@example.com", password: "x" }),
    ).rejects.toMatchObject({ code: "disabled" });
    await expect(credentials.authorize({})).rejects.toMatchObject({
      code: "invalid",
    });
  });

  it("keeps both tokens in the cookie, but only one reaches the browser", async () => {
    const token = await jwt({
      token: { sub: "1" },
      user: { ...SESSION, role: "ADMIN" },
    });
    expect(token).toMatchObject({ accessToken: "a", refreshToken: "r" });

    const session = await callbacks.session!({
      session: { user: { name: "Asha" } },
      token,
    } as never);
    expect(session).toEqual({
      accessToken: "a",
      user: { name: "Asha", role: "ADMIN" },
    });
  });
});

describe("connecting LinkedIn", () => {
  it("adds it to the session that is already there", async () => {
    jest
      .mocked(getToken)
      .mockImplementation(async ({ secureCookie }) =>
        secureCookie ? SESSION : null,
      );

    expect(
      await jwt({ token: { sub: "linkedin-person" }, account: LINKEDIN }),
    ).toEqual(SESSION);
    expect(connectLinkedIn).toHaveBeenCalledWith(SESSION, LINKEDIN);
  });

  it("signs nobody in on its own", async () => {
    expect(
      await jwt({ token: { sub: "linkedin-person" }, account: LINKEDIN }),
    ).toBeNull();
    expect(connectLinkedIn).not.toHaveBeenCalled();
  });
});

describe("opening a page without a session", () => {
  const open = async (cookie?: string) => {
    const request = new NextRequest(
      "https://ignova-bot.vercel.app/dashboard/content/1?tab=image",
      { headers: cookie ? { cookie } : {} },
    );
    const answer = await callbacks.authorized!({ request, auth: null });
    return new URL((answer as Response).headers.get("location")!);
  };

  it("goes to the login page and remembers where the person wanted to go", async () => {
    const login = await open();

    expect(login.pathname).toBe("/login");
    expect(login.searchParams.get("callbackUrl")).toBe(
      "/dashboard/content/1?tab=image",
    );
    expect(login.searchParams.has("reason")).toBe(false);
  });

  it("says when an earlier session has ended", async () => {
    const login = await open("__Secure-authjs.session-token=old");

    expect(login.searchParams.get("reason")).toBe("expired");
  });
});
