export type ThemeMode = "light" | "dark";

export interface ThemeColors {
  outerBg: string;
  screenBg: string;
  surfaceBg: string;
  subtleSurfaceBg: string;
  border: string;
  divider: string;
  inputBg: string;
  inputBorder: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentText: string;
  primaryBtnBg: string;
  primaryBtnText: string;
  secondaryBtnBg: string;
  secondaryBtnText: string;
  stockBadgeBg: string;
  stockBadgeText: string;
  cryptoBadgeBg: string;
  cryptoBadgeText: string;
  changeUp: string;
  changeDown: string;
  changeNeutral: string;
  emptyBg: string;
  emptyBorder: string;
  emptyBadgeBg: string;
  emptyBadgeText: string;
  errorBg: string;
  errorBorder: string;
  errorTitle: string;
  errorText: string;
  errorBtnBg: string;
  errorBtnText: string;
  dangerSoftBg: string;
  dangerSoftText: string;
  warningBg: string;
  warningBorder: string;
  warningAccent: string;
  warningTitle: string;
  warningText: string;
  warningCardBg: string;
  warningInlineBg: string;
  successBg: string;
  successBorder: string;
  successText: string;
  conflictBg: string;
  conflictBorder: string;
  conflictText: string;
}

export const LIGHT_COLORS: ThemeColors = {
  outerBg: "#F1F5F9",
  screenBg: "#F8FAFC",
  surfaceBg: "#FFFFFF",
  subtleSurfaceBg: "#F1F5F9",
  border: "#E2E8F0",
  divider: "#F1F5F9",
  inputBg: "#FFFFFF",
  inputBorder: "#CBD5E1",
  textPrimary: "#0F172A",
  textSecondary: "#475569",
  textMuted: "#64748B",
  accent: "#1D4ED8",
  accentText: "#FFFFFF",
  primaryBtnBg: "#0F172A",
  primaryBtnText: "#FFFFFF",
  secondaryBtnBg: "#F1F5F9",
  secondaryBtnText: "#334155",
  stockBadgeBg: "#DBEAFE",
  stockBadgeText: "#1D4ED8",
  cryptoBadgeBg: "#EDE9FE",
  cryptoBadgeText: "#6D28D9",
  changeUp: "#15803D",
  changeDown: "#B91C1C",
  changeNeutral: "#64748B",
  emptyBg: "#F8FAFC",
  emptyBorder: "#CBD5E1",
  emptyBadgeBg: "#E2E8F0",
  emptyBadgeText: "#475569",
  errorBg: "#FEF2F2",
  errorBorder: "#DC2626",
  errorTitle: "#991B1B",
  errorText: "#7F1D1D",
  errorBtnBg: "#DC2626",
  errorBtnText: "#FFFFFF",
  dangerSoftBg: "#FEE2E2",
  dangerSoftText: "#B91C1C",
  warningBg: "#FFFBEB",
  warningBorder: "#F59E0B",
  warningAccent: "#D97706",
  warningTitle: "#78350F",
  warningText: "#92400E",
  warningCardBg: "#FFFDF7",
  warningInlineBg: "#FEF3C7",
  successBg: "#ECFDF5",
  successBorder: "#10B981",
  successText: "#065F46",
  conflictBg: "#EFF6FF",
  conflictBorder: "#3B82F6",
  conflictText: "#1E40AF",
};

export const DARK_COLORS: ThemeColors = {
  outerBg: "#020617",
  screenBg: "#0B1120",
  surfaceBg: "#111827",
  subtleSurfaceBg: "#1E293B",
  border: "#334155",
  divider: "#1E293B",
  inputBg: "#0F172A",
  inputBorder: "#475569",
  textPrimary: "#F8FAFC",
  textSecondary: "#CBD5E1",
  textMuted: "#94A3B8",
  accent: "#3B82F6",
  accentText: "#FFFFFF",
  primaryBtnBg: "#F8FAFC",
  primaryBtnText: "#0F172A",
  secondaryBtnBg: "#1E293B",
  secondaryBtnText: "#E2E8F0",
  stockBadgeBg: "#1E3A8A",
  stockBadgeText: "#93C5FD",
  cryptoBadgeBg: "#3B0764",
  cryptoBadgeText: "#D8B4FE",
  changeUp: "#4ADE80",
  changeDown: "#F87171",
  changeNeutral: "#94A3B8",
  emptyBg: "#111827",
  emptyBorder: "#475569",
  emptyBadgeBg: "#334155",
  emptyBadgeText: "#E2E8F0",
  errorBg: "#450A0A",
  errorBorder: "#EF4444",
  errorTitle: "#FCA5A5",
  errorText: "#FECACA",
  errorBtnBg: "#DC2626",
  errorBtnText: "#FFFFFF",
  dangerSoftBg: "#450A0A",
  dangerSoftText: "#FCA5A5",
  warningBg: "#451A03",
  warningBorder: "#F59E0B",
  warningAccent: "#F59E0B",
  warningTitle: "#FDE68A",
  warningText: "#FEF3C7",
  warningCardBg: "#1C1408",
  warningInlineBg: "#451A03",
  successBg: "#064E3B",
  successBorder: "#10B981",
  successText: "#A7F3D0",
  conflictBg: "#172554",
  conflictBorder: "#3B82F6",
  conflictText: "#BFDBFE",
};

export function getThemeColors(mode: ThemeMode): ThemeColors {
  return mode === "dark" ? DARK_COLORS : LIGHT_COLORS;
}

export function toggleThemeMode(mode: ThemeMode): ThemeMode {
  return mode === "dark" ? "light" : "dark";
}

export function parseThemeMode(raw: string | null | undefined): ThemeMode | null {
  if (raw === "light" || raw === "dark") {
    return raw;
  }
  return null;
}
