export const DEFAULT_LOCAL_API_URL = "http://127.0.0.1:8000";
export const DEFAULT_ANDROID_EMULATOR_API_URL = "http://10.0.2.2:8000";

export function resolveApiBaseUrl(envUrl?: string, platformOs?: string): string {
  const trimmed = envUrl?.trim();
  if (trimmed) {
    return trimmed.replace(/\/+$/, "");
  }
  if (platformOs === "android") {
    return DEFAULT_ANDROID_EMULATOR_API_URL;
  }
  return DEFAULT_LOCAL_API_URL;
}
