import { pause, type Drag, type PointerPoint } from "./messages";

type Task = { abort: AbortController; token: string; finished: Promise<void> };
const tabs = new Map<number, Task>();

async function play(tabId: number, drag: Drag, signal: AbortSignal) {
  const api = chrome.debugger;
  const session = { tabId };
  const kind = drag.kind === "click" ? "click" : "drag";
  const points = drag.points;
  const press =
    kind === "click" ? points.length - 1 : Math.max(0, Math.min(points.length - 1, drag.press ?? 0));
  const hold = Math.max(0, Math.min(500, drag.hold ?? 0));
  signal.throwIfAborted();
  await api.attach(session, "1.3");
  let attached = true;
  let pressed = false;
  let last = points[0]!;
  const dispatch = (type: string, buttons: number, button: string, clickCount: number) =>
    api.sendCommand(session, "Input.dispatchMouseEvent", {
      type,
      x: last.x,
      y: last.y,
      button,
      buttons,
      clickCount,
    });
  const move = async (point: PointerPoint, buttons: number, button: string) => {
    last = point;
    await dispatch("mouseMoved", buttons, button, 0);
    if (point.wait) await pause(point.wait, signal);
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
      if (hold) await pause(hold, signal);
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
    if (attached) await api.detach(session).catch(() => {});
  }
}

export async function handlePointer(data: Drag, sender: chrome.runtime.MessageSender) {
  const id = sender.tab?.id;
  if (
    !id ||
    !/^https:\/\/(www\.)?(chess\.com|lichess\.org)\//.test(sender.url ?? "") ||
    sender.frameId !== 0
  )
    throw Error("Invalid board");
  const previous = tabs.get(id);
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
    .then(() => play(id, data, abort.signal));
  const task = { abort, token: data.token, finished };
  tabs.set(id, task);
  try {
    await finished;
    return { ok: true };
  } finally {
    if (tabs.get(id) === task) tabs.delete(id);
  }
}
