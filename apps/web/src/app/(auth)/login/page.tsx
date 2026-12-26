"use client";

import { use, useState } from "react";
import { signIn } from "next-auth/react";
import { IGNOVA_BRAND } from "@ignova/shared-types";
import { ThemeToggle } from "@/components/theme-toggle";
import type { LoginFailure } from "@/lib/auth/api-session";

const FAILURE_MESSAGES: Record<LoginFailure, string> = {
  invalid: "The email address or password is wrong.",
  disabled: "This account is switched off. Ask an administrator.",
  too_many_attempts: "Too many attempts. Try again in 15 minutes.",
  unreachable:
    "The server is not answering. It may be starting up, so try again in a minute.",
};

/** The page to open after signing in. Addresses on other sites are ignored. */
function destination(callbackUrl?: string): string {
  const { origin } = window.location;
  try {
    const url = new URL(callbackUrl ?? "", origin);
    if (url.origin === origin && url.pathname.startsWith("/dashboard")) {
      return `${url.pathname}${url.search}`;
    }
  } catch {
    // Not an address.
  }
  return "/dashboard";
}

export default function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string; callbackUrl?: string }>;
}) {
  const { reason, callbackUrl } = use(searchParams);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      const result = await signIn("credentials", {
        redirect: false,
        email,
        password,
      });

      if (!result?.error) {
        // A full page load, so nothing from an earlier session is left over.
        window.location.assign(destination(callbackUrl));
        return;
      }
      setError(
        FAILURE_MESSAGES[result.code as LoginFailure] ??
          FAILURE_MESSAGES.unreachable,
      );
    } catch {
      setError(FAILURE_MESSAGES.unreachable);
    }
    setLoading(false);
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#f8fafc] dark:bg-[#061124] px-4 relative">
      <div className="absolute top-4 right-4">
        <ThemeToggle variant="compact" />
      </div>
      <div className="w-full max-w-md p-8 space-y-8 bg-white dark:bg-[#0c1b33] rounded-xl shadow-lg dark:shadow-2xl border border-slate-200 dark:border-slate-800">
        <div className="text-center space-y-2">
          <div className="inline-flex px-3 py-1 rounded-md bg-slate-900 dark:bg-white items-baseline">
            <span className="font-black text-2xl text-white dark:text-[#0c1b33] tracking-tight">
              ignov
            </span>
            <span className="font-black text-2xl text-[#f97316] dark:text-[#ea580c] tracking-tight">
              a
            </span>
          </div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
            {IGNOVA_BRAND.name}
          </h2>
          <p className="text-xs text-orange-700 dark:text-orange-400 uppercase tracking-widest font-semibold">
            {IGNOVA_BRAND.subTagline}
          </p>
        </div>

        <form className="mt-6 space-y-6" onSubmit={handleSubmit}>
          {reason === "expired" && !error && (
            <div
              role="status"
              className="p-3 rounded bg-amber-50 border border-amber-200 text-amber-800 dark:bg-amber-500/10 dark:border-amber-500/40 dark:text-amber-200 text-sm"
            >
              Your session has expired. Sign in to continue where you left off.
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="p-3 rounded bg-rose-50 border border-rose-200 text-rose-700 dark:bg-red-900/50 dark:border-red-500/50 dark:text-red-200 text-sm"
            >
              {error}
            </div>
          )}

          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-gray-300">
                Email address
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 block w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md shadow-xs placeholder-slate-500 dark:placeholder-slate-400 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-orange-500 sm:text-sm"
                placeholder={IGNOVA_BRAND.adminEmail}
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-gray-300">
                Password
              </label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 block w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md shadow-xs placeholder-slate-500 dark:placeholder-slate-400 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-orange-500 sm:text-sm"
                placeholder="••••••••"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full flex justify-center py-2.5 px-4 border border-transparent rounded-md shadow-sm text-sm font-semibold text-white bg-orange-700 hover:bg-orange-800 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-orange-500 focus:ring-offset-white dark:focus:ring-offset-[#0c1b33] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {loading ? "Signing in..." : "Sign in"}
          </button>
        </form>
      </div>
    </div>
  );
}
