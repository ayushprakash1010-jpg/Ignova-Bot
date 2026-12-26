import NextAuth, { CredentialsSignin } from "next-auth";
import { getToken, type JWT } from "next-auth/jwt";
import CredentialsProvider from "next-auth/providers/credentials";
import LinkedIn from "next-auth/providers/linkedin";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import {
  connectLinkedIn,
  logIn,
  renewIfDue,
  type ApiSession,
  type LinkedInAccount,
  type LoginFailure,
} from "./src/lib/auth/api-session";

/** The session cookie's content: the library's own fields plus ours. */
type SessionToken = JWT & Partial<ApiSession>;

/** Tells the login page why a sign-in failed. */
class LoginError extends CredentialsSignin {
  constructor(public code: LoginFailure) {
    super();
  }
}

/** The session of the person who is connecting LinkedIn. */
async function currentToken(): Promise<SessionToken | null> {
  const req = { headers: await headers() };
  const secret = process.env.AUTH_SECRET;
  // The cookie has another name on https than on a local http address.
  return (
    (await getToken({ req, secret, secureCookie: true })) ??
    (await getToken({ req, secret, secureCookie: false }))
  );
}

/**
 * Connecting LinkedIn adds a connection to the session that is already there.
 * A LinkedIn account on its own never signs anyone in.
 */
async function linkLinkedIn(
  account: LinkedInAccount,
): Promise<SessionToken | null> {
  const token = await currentToken();
  const session = token && (await renewIfDue(token));
  if (session && !(await connectLinkedIn(session, account))) {
    console.error("The API did not store the LinkedIn connection");
  }
  return session;
}

export const { handlers, signIn, signOut, auth } = NextAuth({
  secret: process.env.AUTH_SECRET,
  providers: [
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize({ email, password }) {
        if (typeof email !== "string" || typeof password !== "string") {
          throw new LoginError("invalid");
        }
        const result = await logIn(email, password);
        if (result.failure) throw new LoginError(result.failure);
        return result.user;
      },
    }),
    LinkedIn({
      clientId: process.env.AUTH_LINKEDIN_ID,
      clientSecret: process.env.AUTH_LINKEDIN_SECRET,
      authorization: {
        params: {
          scope: "openid profile email w_member_social",
        },
      },
    }),
  ],
  callbacks: {
    /** Runs at sign-in and whenever the session is read. Null ends the session. */
    async jwt({ token, user, account }) {
      if (account?.provider === "linkedin") return linkLinkedIn(account);
      if (user) {
        const { accessToken, refreshToken, role } = user;
        return { ...token, accessToken, refreshToken, role };
      }
      return renewIfDue(token as SessionToken);
    },
    session({ session, token }) {
      const { accessToken, role } = token as JWT & ApiSession;
      return { ...session, accessToken, user: { ...session.user, role } };
    },
    /** Guards the pages that `src/middleware.ts` matches. */
    authorized({ request, auth: session }) {
      if (session) return true;
      const { pathname, search } = request.nextUrl;
      const login = new URL("/login", request.nextUrl);
      login.searchParams.set("callbackUrl", `${pathname}${search}`);
      const wasSignedIn = request.cookies
        .getAll()
        .some(({ name }) => name.includes("authjs.session-token"));
      if (wasSignedIn) login.searchParams.set("reason", "expired");
      return NextResponse.redirect(login);
    },
  },
  pages: {
    signIn: "/login",
  },
  session: { strategy: "jwt" },
});
