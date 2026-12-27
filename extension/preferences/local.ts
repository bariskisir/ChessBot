import { normalizeSettings, type Settings } from "./schema";

const key = "chessbotPreferencesV2";

export async function loadSettings(): Promise<Settings> {
  const data = await chrome.storage.local.get(key);
  return normalizeSettings(data[key]);
}

export async function saveSettings(settings: Settings) {
  await chrome.storage.local.set({ [key]: normalizeSettings(settings) });
}
