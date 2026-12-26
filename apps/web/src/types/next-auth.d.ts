import type { DefaultSession } from "next-auth";
import type { ApiSession } from "@/lib/auth/api-session";

declare module "next-auth" {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type -- adds our fields to the library's type
  interface User extends Partial<ApiSession> {}

  interface Session {
    accessToken: string;
    user: { role?: string } & DefaultSession["user"];
  }
}
