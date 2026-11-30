import { useCallback, useEffect, useState } from "react";

export type AteqoTheme = "light" | "dark";

const THEME_STORAGE_KEY = "ateqo_theme_v1";
const THEME_EVENT = "ateqo-theme-change";

export function getInitialTheme(): AteqoTheme {
  if (typeof window === "undefined") return "light";
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === "dark" || saved === "light") return saved;
  } catch {
    // ignore storage errors
  }
  return "light";
}

export function applyThemeToDocument(theme: AteqoTheme): void {
  if (typeof document === "undefined") return;
  const isDark = theme === "dark";
  document.documentElement.classList.toggle("dark", isDark);
  document.documentElement.style.colorScheme = isDark ? "dark" : "light";

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute("content", isDark ? "#0A0A0A" : "#F7F7F5");
  }
}

export function useTheme() {
  const [theme, setThemeState] = useState<AteqoTheme>(() => getInitialTheme());

  useEffect(() => {
    applyThemeToDocument(theme);
  }, [theme]);

  useEffect(() => {
    const onExternal = (evt: Event) => {
      const next = (evt as CustomEvent<AteqoTheme>).detail;
      if (next === "dark" || next === "light") {
        setThemeState(next);
      }
    };
    window.addEventListener(THEME_EVENT, onExternal);
    return () => window.removeEventListener(THEME_EVENT, onExternal);
  }, []);

  const setTheme = useCallback((next: AteqoTheme) => {
    setThemeState(next);
    applyThemeToDocument(next);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // ignore
    }
    window.dispatchEvent(new CustomEvent<AteqoTheme>(THEME_EVENT, { detail: next }));
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme(theme === "dark" ? "light" : "dark");
  }, [theme, setTheme]);

  return {
    theme,
    isDark: theme === "dark",
    setTheme,
    toggleTheme,
  };
}
