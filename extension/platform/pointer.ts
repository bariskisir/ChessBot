import { pause, type Drag } from "./messages";

type Task = { abort: AbortController; token: string; finished: Promise<void> };
const tabs = new Map<number, Task>();

async function play(tabId: number, drag: Drag, signal: AbortSignal) {
  const api = chrome.debugger;
  const session = { tabId };
  signal.throwIfAborted();
  await api.attach(session, "1.3");
  let pressed = false;
  let last = drag.points[0]!;
  const dispatch = (type: string, buttons: number) =>
    api.sendCommand(session, "Input.dispatchMouseEvent", {
      type,
      x: last.x,
      y: last.y,
      button: "left",
      buttons,
      clickCount: type === "mouseMoved" ? 0 : 1,
    });
  try {
    signal.throwIfAborted();
    await dispatch("mousePressed", 1);
    pressed = true;
    for (const point of drag.points.slice(1)) {
      await pause(16, signal);
      last = point;
      await dispatch("mouseMoved", 1);
    }
    signal.throwIfAborted();
    await dispatch("mouseReleased", 0);
    pressed = false;
  } finally {
    if (pressed) {
      last = drag.points[0]!;
      await dispatch("mouseReleased", 0).catch(() => {});
    }
    await api.detach(session).catch(() => {});
  }
}

export async function handlePointer(data: Drag, sender: chrome.runtime.MessageSender) {
  const id = sender.tab?.id;
  if (!id || !/^https:\/\/(www\.)?lichess\.org\//.test(sender.url ?? "") || sender.frameId !== 0)
    throw Error("Invalid board");
  const previous = tabs.get(id);
  if (
    !Array.isArray(data.points) ||
    data.points.length > 24 ||
    data.points.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y))
  )
    throw Error("Invalid input");
  if (!data.points.length) {
    if (previous?.token === data.token) previous.abort.abort();
    return;
  }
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
