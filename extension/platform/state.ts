import type { TabRequest } from "./messages";

const prefix = "transientState:";
let storageKey = prefix + "shared";
let cache: Record<string, string> = {};
let writing: Promise<void> = Promise.resolve();

function persist() {
  const snapshot = cache;
  const task = writing
    .catch(() => {})
    .then(() => chrome.storage.local.set({ [storageKey]: snapshot }));
  writing = task;
  return task;
}

export async function prepareState() {
  let tabId: number | null = null;
  try {
    const reply = await chrome.runtime.sendMessage({
      target: "background",
      action: "tab",
    } satisfies TabRequest);
    if (typeof reply?.tabId === "number") tabId = reply.tabId;
  } catch {}
  storageKey = prefix + (tabId ?? "shared");
  try {
    const data = await chrome.storage.local.get(storageKey);
    const value: unknown = data[storageKey];
    cache =
      value && typeof value === "object"
        ? Object.fromEntries(
            Object.entries(value as Record<string, unknown>).filter(
              (entry): entry is [string, string] => typeof entry[1] === "string",
            ),
          )
        : {};
  } catch {
    cache = {};
  }
}

export function readState(key: string) {
  return cache[key] ?? null;
}

export async function writeState(key: string, value: string) {
  cache = { ...cache, [key]: value };
  await persist();
}

export async function removeState(key: string) {
  if (!(key in cache)) return;
  const next = { ...cache };
  delete next[key];
  cache = next;
  await persist();
}
