import { validateFen } from "chess.js";
import { normalizeSettings } from "../preferences/schema";
import { message } from "../platform/messages";
import { evaluator, type EngineId } from "./catalog";
import { Channel } from "./channel";
import type { EngineRequest, EngineResponse } from "./protocol";

type Job = { data: EngineRequest; reply: (result: EngineResponse) => void; abort: AbortController };
const pool = new Map<EngineId, Channel>();
const waiting = new Map<string, Job>();
let running: Job | undefined;

function acquire(id: EngineId) {
  if (id !== evaluator) {
    for (const [other, channel] of pool) {
      if (other !== id && other !== evaluator) {
        channel.close();
        pool.delete(other);
      }
    }
  }
  const cached = pool.get(id);
  if (cached?.usable) return cached;
  const channel = new Channel(id);
  pool.set(id, channel);
  return channel;
}

async function processQueue() {
  if (running) return;
  for (const [owner, job] of waiting) {
    running = job;
    waiting.delete(owner);
    const { data, reply, abort } = job;
    const id = data.settings.engine;
    try {
      const result = await acquire(id).run(data, abort.signal);
      if (!abort.signal.aborted) reply({ result });
    } catch (e) {
      if (!abort.signal.aborted) {
        pool.get(id)?.close();
        reply({ error: message(e) });
      }
    } finally {
      running = undefined;
    }
  }
}
function cancel(job?: Job) {
  if (!job || job.abort.signal.aborted) return;
  job.abort.abort();
  job.reply({ error: "Analysis canceled" });
}

chrome.runtime.onMessage.addListener((data: EngineRequest, _sender, reply) => {
  if (data?.target !== "engine") return;
  const { owner, action, fen } = data;
  cancel(waiting.get(owner));
  waiting.delete(owner);
  if (running?.data.owner === owner) cancel(running);
  if (action === "stop") {
    reply({ stopped: true });
    return;
  }
  if (
    action !== "analyze" ||
    typeof fen !== "string" ||
    fen.length > 200 ||
    /[\r\n]/.test(fen) ||
    !validateFen(fen).ok
  ) {
    reply({ error: "Invalid position" });
    return;
  }
  if (waiting.size >= 12) {
    reply({ error: "Engine busy" });
    return;
  }
  const request = { ...data, settings: normalizeSettings(data.settings) };
  if (!Number.isFinite(request.deadline)) delete request.deadline;
  waiting.set(owner, { data: request, reply, abort: new AbortController() });
  void processQueue();
  return true;
});
