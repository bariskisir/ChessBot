import type { Analysis, EngineRequest } from "../search/protocol";
import type { Settings } from "../preferences/schema";
export type Point = { x: number; y: number };
export type PointerPoint = Point & { wait?: number };
export type Drag = {
  target: "pointer";
  token: string;
  points: PointerPoint[];
  kind?: "drag" | "click";
  press?: number;
  hold?: number;
};
export type TabRequest = { target: "background"; action: "tab" };
export type KeepRequest = { target: "background"; action: "keep" };
export type Request = Drag | EngineRequest | TabRequest | KeepRequest;

export function pause(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted();
    function cancel() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", cancel);
      resolve();
    }, ms);
    signal.addEventListener("abort", cancel, { once: true });
  });
}

export function message(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

let stopping = Promise.resolve();
export function interrupt() {
  stopping = stopping.then(async () => {
    try {
      await chrome.runtime.sendMessage({ target: "background", action: "stop" });
    } catch {}
  });
  return stopping;
}

export async function query(
  fen: string,
  settings: Settings,
  signal: AbortSignal,
  deadline?: number,
): Promise<Analysis> {
  await stopping;
  signal.throwIfAborted();
  const onAbort = () => void interrupt();
  signal.addEventListener("abort", onAbort, { once: true });
  try {
    const reply = await chrome.runtime.sendMessage({
      target: "background",
      action: "analyze",
      fen,
      settings,
      deadline,
    });
    signal.throwIfAborted();
    if (reply?.result?.fen !== fen) throw Error(reply?.error ?? "Engine unavailable");
    return reply.result;
  } finally {
    signal.removeEventListener("abort", onAbort);
  }
}
