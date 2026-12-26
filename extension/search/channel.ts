import { engines, type EngineId } from "./catalog";
import { parseInfo, type EngineRequest, type Analysis, type Variation } from "./protocol";

export class Channel {
  private worker: Worker;
  private receive?: (line: string) => void;
  private fail?: (err: Error) => void;
  private ready = false;
  private closed = false;
  private lines = 0;
  constructor(readonly id: EngineId) {
    this.worker = new Worker(engines[id].url);
    this.worker.onmessage = (event) => {
      if (typeof event.data === "string") this.receive?.(event.data.trim());
    };
    this.worker.onerror = (error) => this.close(new Error(error.message));
  }
  get usable() {
    return !this.closed;
  }
  close(reason = Error("Worker closed")) {
    this.closed = true;
    this.worker.terminate();
    this.fail?.(reason);
  }
  private exchange(
    commands: string[],
    end: string,
    timeout: number,
    progress?: (line: string) => boolean,
    signal?: AbortSignal,
  ) {
    return new Promise<string>((resolve, reject) => {
      let timer: ReturnType<typeof setTimeout>;
      const arm = (ms: number) => {
        clearTimeout(timer);
        timer = setTimeout(() => this.close(Error(engines[this.id].name + " timed out")), ms);
      };
      const stop = () => {
        if (this.id.startsWith("lozza")) this.close();
        else {
          this.lines = 0;
          arm(2000);
          this.worker.postMessage("stop");
        }
      };
      const cleanup = () => {
        clearTimeout(timer);
        signal?.removeEventListener("abort", stop);
        delete this.receive;
        delete this.fail;
      };
      this.fail = (error) => {
        cleanup();
        reject(error);
      };
      this.receive = (line) => {
        if (line.split(" ", 1)[0] === end) {
          cleanup();
          resolve(line);
        } else if (!signal?.aborted && progress?.(line)) arm(timeout);
      };
      arm(timeout);
      signal?.addEventListener("abort", stop, { once: true });
      for (const command of commands) this.worker.postMessage(command);
    });
  }
  async run(job: EngineRequest, signal: AbortSignal): Promise<Analysis> {
    const spec = engines[this.id];
    if (!this.ready) {
      let verified = false;
      await this.exchange(["uci"], "uciok", 20000, (line) => {
        if (line.startsWith("id name ")) verified = spec.identity.test(line);
        return false;
      });
      if (!verified) throw Error("Unexpected engine identity for " + spec.name);
      this.worker.postMessage("setoption name Hash value " + (this.id === "stockfish-10" ? 16 : 32));
      this.ready = true;
    }
    signal.throwIfAborted();
    const { settings, fen, deadline } = job;
    if (this.lines !== settings.lines) {
      await this.exchange(["setoption name MultiPV value " + settings.lines, "isready"], "readyok", 20000);
      this.lines = settings.lines;
    }
    signal.throwIfAborted();
    const limit = deadline === undefined ? "" : " movetime " + Math.max(1, Math.floor(deadline - Date.now()));
    const variations: Variation[] = [];
    const peaks = new Map<number, { nodes: number; depth: number }>();
    const result = await this.exchange(
      ["position fen " + fen, "go depth " + settings.depth + limit],
      "bestmove",
      60000,
      (line) => {
        if (!line.startsWith("info ")) return false;
        const parsed = parseInfo(line, fen);
        if (parsed && parsed.index >= 0 && parsed.index < settings.lines)
          variations[parsed.index] = parsed.variation;
        const rank = Number(/\bmultipv (\d+)/.exec(line)?.[1] ?? 1);
        const n = Number(/\bnodes (\d+)/.exec(line)?.[1] ?? 0);
        const depth = Number(/\bdepth (\d+)/.exec(line)?.[1] ?? 0);
        const max = peaks.get(rank) ?? { nodes: 0, depth: 0 };
        if (n <= max.nodes && depth <= max.depth) return false;
        peaks.set(rank, { nodes: Math.max(n, max.nodes), depth: Math.max(depth, max.depth) });
        return true;
      },
      signal,
    );
    signal.throwIfAborted();
    return {
      fen,
      bestMove: result.split(/\s+/)[1] ?? "",
      variations: variations.filter(Boolean),
      timeLimited: deadline !== undefined,
    };
  }
}
