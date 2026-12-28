import { pause, type Drag, type PointerPoint } from "./messages";

type Task = { abort: AbortController; token: string; finished: Promise<void> };
type TabSession = { attached: boolean; attaching: Promise<void> | undefined; task: Task | undefined };
const sessions = new Map<number, TabSession>();

function validHost(url: string | undefined) {
  return /^https:\/\/(www\.)?(chess\.com|lichess\.org)\//.test(url ?? "");
}

function link(tabId: number) {
  let session = sessions.get(tabId);
  if (!session) {
    session = { attached: false, attaching: undefined, task: undefined };
    sessions.set(tabId, session);
  }
  return session;
}

async function ensureAttached(tabId: number, session: TabSession) {
  if (session.attached) return;
  if (session.attaching) return session.attaching;
  const attempt = (async () => {
    try {
      await chrome.debugger.attach({ tabId }, "1.3");
      session.attached = true;
    } catch (error) {
      try {
        await chrome.debugger.sendCommand({ tabId }, "Runtime.evaluate", { expression: "void 0" });
        session.attached = true;
      } catch {
        throw error;
      }
    }
  })().finally(() => {
    session.attaching = undefined;
  });
  session.attaching = attempt;
  return attempt;
}

chrome.debugger.onDetach.addListener((source) => {
  if (source.tabId === undefined) return;
  const session = sessions.get(source.tabId);
  if (session) session.attached = false;
});

export async function warmPointer(tabId: number | undefined, url: string | undefined) {
  if (tabId === undefined || !validHost(url)) return;
  await ensureAttached(tabId, link(tabId));
}

async function play(tabId: number, session: TabSession, drag: Drag, signal: AbortSignal) {
  const target = { tabId };
  const kind = drag.kind === "click" ? "click" : "drag";
  const points = drag.points;
  const press =
    kind === "click" ? points.length - 1 : Math.max(0, Math.min(points.length - 1, drag.press ?? 0));
  const hold = Math.max(0, Math.min(500, drag.hold ?? 0));
  signal.throwIfAborted();
  await ensureAttached(tabId, session);
  let pressed = false;
  let last = points[0]!;
  let due = performance.now();
  const dispatch = (type: string, buttons: number, button: string, clickCount: number) =>
    chrome.debugger.sendCommand(target, "Input.dispatchMouseEvent", {
      type,
      x: last.x,
      y: last.y,
      button,
      buttons,
      clickCount,
    });
  const wait = async (ms: number) => {
    if (!ms) return;
    const now = performance.now();
    due = Math.max(due, now - 40) + ms;
    const remaining = due - now;
    if (remaining >= 1) await pause(Math.round(remaining), signal);
  };
  const move = async (point: PointerPoint, buttons: number, button: string) => {
    last = point;
    await dispatch("mouseMoved", buttons, button, 0);
    if (point.wait) await wait(point.wait);
  };
  try {
    signal.throwIfAborted();
    for (let i = 0; i < points.length; i++) {
      const point = points[i]!;
      if (i <= press) await move(point, 0, "none");
      else await move(point, 1, "left");
      if (i !== press) continue;
      signal.throwIfAborted();
      last = point;
      await dispatch("mousePressed", 1, "left", 1);
      pressed = true;
      if (hold) await wait(hold);
      if (kind === "click") {
        await dispatch("mouseReleased", 0, "left", 1);
        pressed = false;
      }
    }
    if (kind === "drag") {
      signal.throwIfAborted();
      last = points.at(-1)!;
      await dispatch("mouseReleased", 0, "left", 1);
      pressed = false;
    }
  } finally {
    if (pressed) await dispatch("mouseReleased", 0, "left", 1).catch(() => {});
  }
}

export async function handlePointer(data: Drag, sender: chrome.runtime.MessageSender) {
  const id = sender.tab?.id;
  if (!id || !validHost(sender.url) || sender.frameId !== 0) throw Error("Invalid board");
  const session = link(id);
  const previous = session.task;
  if (
    !Array.isArray(data.points) ||
    data.points.length > 160 ||
    data.points.some(
      (point) =>
        !Number.isFinite(point.x) ||
        !Number.isFinite(point.y) ||
        (point.wait !== undefined && (!Number.isFinite(point.wait) || point.wait < 0 || point.wait > 500)),
    )
  )
    throw Error("Invalid input");
  if (!data.points.length) {
    if (previous?.token === data.token) previous.abort.abort();
    return;
  }
  if (data.kind !== undefined && data.kind !== "drag" && data.kind !== "click")
    throw Error("Invalid input");
  if (
    data.press !== undefined &&
    (!Number.isInteger(data.press) || data.press < 0 || data.press >= data.points.length)
  )
    throw Error("Invalid input");
  if (
    data.hold !== undefined &&
    (!Number.isFinite(data.hold) || data.hold < 0 || data.hold > 500)
  )
    throw Error("Invalid input");
  previous?.abort.abort();
  const abort = new AbortController();
  const finished = (previous?.finished ?? Promise.resolve())
    .catch(() => {})
    .then(() => play(id, session, data, abort.signal));
  const task = { abort, token: data.token, finished };
  session.task = task;
  try {
    await finished;
    return { ok: true };
  } finally {
    if (session.task === task) session.task = undefined;
  }
}
