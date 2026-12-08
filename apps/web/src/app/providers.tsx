"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { SessionProvider } from "next-auth/react";
import { Toaster } from "sonner";

export type AppTheme = "light" | "dark";

const THEME_STORAGE_KEY = "ignova:theme";

interface ThemeContextValue {
  theme: AppTheme;
  setTheme: (next: AppTheme) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: "light",
  setTheme: () => {},
  toggleTheme: () => {},
});

export function useTheme() {
  return useContext(ThemeContext);
}

function applyDocumentTheme(next: AppTheme) {
  const root = document.documentElement;
  root.classList.toggle("dark", next === "dark");
  root.style.colorScheme = next;
}

export function Providers({ children }: { children: React.ReactNode }) {
  // Ensure a single QueryClient instance is created per request lifecycle
  // by using useState with an initializer function.
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 60 * 1000,
            retry: 1,
            refetchOnWindowFocus: false,
          },
        },
      }),
  );

  const [theme, setThemeState] = useState<AppTheme>("light");

  useEffect(() => {
    const id = window.requestAnimationFrame(() => {
      try {
        const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
        const next: AppTheme = saved === "dark" ? "dark" : "light";
        setThemeState(next);
        applyDocumentTheme(next);
      } catch {
        applyDocumentTheme("light");
      }
    });
    return () => window.cancelAnimationFrame(id);
  }, []);

  const setTheme = useCallback((next: AppTheme) => {
    setThemeState(next);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Ignore storage failures in restricted contexts.
    }
    applyDocumentTheme(next);
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme(theme === "dark" ? "light" : "dark");
  }, [theme, setTheme]);

  return (
    <ThemeContext.Provider value={{ theme, setTheme, toggleTheme }}>
      <SessionProvider>
        <QueryClientProvider client={queryClient}>
          {children}
          <Toaster theme={theme} richColors position="top-right" />
        </QueryClientProvider>
      </SessionProvider>
    </ThemeContext.Provider>
  );
}
