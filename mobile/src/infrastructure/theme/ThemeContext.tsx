import React, { createContext, useContext, useMemo, useState } from "react";
import { useColorScheme } from "react-native";

import { readPreference, writePreference } from "../storage/preferences";
import {
  getThemeColors,
  parseThemeMode,
  toggleThemeMode,
  type ThemeColors,
  type ThemeMode,
} from "./theme";

const THEME_STORAGE_KEY = "nanostreet.theme_mode";

interface ThemeContextValue {
  mode: ThemeMode;
  colors: ThemeColors;
  setMode: (mode: ThemeMode) => void;
  toggleMode: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const [mode, setModeState] = useState<ThemeMode>(() => {
    const saved = parseThemeMode(readPreference(THEME_STORAGE_KEY));
    if (saved) return saved;
    return systemScheme === "dark" ? "dark" : "light";
  });

  const value = useMemo<ThemeContextValue>(() => {
    function setMode(next: ThemeMode) {
      setModeState(next);
      writePreference(THEME_STORAGE_KEY, next);
    }

    function toggleMode() {
      setModeState((prev) => {
        const next = toggleThemeMode(prev);
        writePreference(THEME_STORAGE_KEY, next);
        return next;
      });
    }

    return {
      mode,
      colors: getThemeColors(mode),
      setMode,
      toggleMode,
    };
  }, [mode]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useTheme must be used inside ThemeProvider");
  }
  return ctx;
}
