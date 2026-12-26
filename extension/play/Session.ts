import { DEFAULT_SETTINGS, normalizeSettings, type Settings } from "../preferences/schema";
import { saveSettings, loadSettings } from "../preferences/local";
import { message, pause } from "../platform/messages";
import { prepareState } from "../platform/state";
import { Reader, type Snapshot } from "../sites/reader";
import { locate, unmark } from "../sites/surface";
import { promotion, choosePiece } from "../sites/gesture";
import { entered, join, pendingArena, searching, switchArena } from "../sites/arena";
import type { Variation } from "../search/protocol";
import { firstTurn, Watches } from "./budget";
import { follow, forget, returning, trigger } from "./follow";
import { remember, type Suggestion } from "./suggestions";
import { takeTurn } from "./turn";
import { effective } from "../preferences/availability";

export interface View {
  side: "w" | "b";
  thinking: boolean;
  lowTime: boolean;
  ready: boolean;
  running: boolean;
  preferences: Settings;
  average: boolean;
  recent: readonly Suggestion[];
  notice: string;
  problem: boolean;
  score: Variation | null;
}
export const emptyState: View = {
  side: "w",
  thinking: false,
  lowTime: false,
  ready: false,
  running: false,
  preferences: DEFAULT_SETTINGS,
  average: true,
  recent: [],
  notice: "Ready",
  problem: false,
  score: null,
};

export class Session {
  private view = emptyState;
  private disposed = false;
  private work?: AbortController;
  private frame = 0;
  private timer: ReturnType<typeof setInterval>;
  private beat: ReturnType<typeof setInterval>;
  private observer: MutationObserver;
  private positions = new Reader();
  private clocks = new Watches();
  private confirmed = "";
  private sample = "";
  private since = 0;
  private pending = false;
  private locked = false;
  private handled = new WeakSet<Element>();
  private arenaResult = "";
  private match = "";
  private previous = "";
  private best = false;
  private resume = true;

  constructor(private publish: (state: View) => void) {
    this.observer = new MutationObserver((records) => {
      if (!this.view.running) return;
      const watch =
        "wc-chess-board,chess-board,wc-simple-move-list,.round__app,.puzzle-play,.racer--play,.storm--play,.clock-component,.game-over-modal-component,.game-over-arena-button-component,.arena-footer-component";
      if (
        records.some(
          (record) =>
            (record.target instanceof Element ? record.target : record.target.parentElement)?.closest(
              watch,
            ) || Array.from(record.addedNodes).some((node) => node instanceof Element && node.matches(watch)),
        )
      )
        this.schedule();
    });
    this.observer.observe(document.documentElement, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["class", "style", "data-figurine"],
      characterData: true,
    });
    this.timer = setInterval(this.schedule, 300);
    this.beat = setInterval(this.heartbeat, 20000);
    void Promise.all([loadSettings(), prepareState()]).then(
      ([preferences]) => {
        this.set({ ready: true, preferences, average: preferences.averageMove });
        this.schedule();
      },
      () => this.set({ ready: true, notice: "Load failed", problem: true }),
    );
  }
  private set = (update: Partial<View>) => {
    if (this.disposed) return;
    this.view = { ...this.view, ...update };
    this.publish(this.view);
  };
  private schedule = () => {
    if (!this.disposed && !this.frame)
      this.frame = requestAnimationFrame(() => {
        this.frame = 0;
        if (!this.view.ready) return;
        try {
          this.inspect();
        } catch (e) {
          this.error(e);
        }
      });
  };
  private error = (e: unknown) => this.set({ notice: message(e), problem: true, thinking: false });
  private heartbeat = () => {
    if (this.disposed || !this.view.running || !this.view.preferences.autoPlay) return;
    void chrome.runtime.sendMessage({ target: "background", action: "keep" }).catch(() => {});
  };
  private reset() {
    this.work?.abort();
    if (this.view.thinking) this.set({ thinking: false });
    this.confirmed = this.sample = "";
    this.pending = this.locked = false;
    unmark();
  }
  private start() {
    this.reset();
    this.handled = new WeakSet();
    this.arenaResult = "";
    this.set({ running: true, notice: "Starting…", problem: false });
    this.heartbeat();
    this.schedule();
  }
  toggle() {
    this.resume = false;
    forget();
    if (!this.view.running) {
      this.start();
      return;
    }
    this.reset();
    this.set({ running: false, score: null, notice: "Stopped", problem: false });
  }
  change(patch: Partial<Settings>) {
    const preferences = normalizeSettings({ ...this.view.preferences, ...patch });
    this.set({ preferences, average: preferences.averageMove && !this.best });
    void saveSettings(preferences).catch(this.error);
    if (patch.panelPos) return;
    if (!preferences.autoPlay || !preferences.autoNewMatch) forget();
    this.reset();
    this.handled = new WeakSet();
    this.arenaResult = "";
    this.set({ notice: this.view.running ? "Updating…" : "Ready", problem: false });
    this.heartbeat();
    this.schedule();
  }
  private settings = () => effective(this.view.preferences, this.best);
  private run(task: (signal: AbortSignal) => Promise<void>, exclusive = false) {
    this.work?.abort();
    const work = new AbortController();
    this.work = work;
    this.pending = exclusive;
    void task(work.signal)
      .catch((e) => {
        if (!work.signal.aborted) this.error(e);
      })
      .finally(() => {
        if (work.signal.aborted) return;
        this.pending = false;
        this.schedule();
      });
  }
  private observe(s: Snapshot) {
    const match = location.pathname + s.player;
    const clock = this.clocks.sampleClock(s);
    const before = this.best;
    const newOpening =
      !!this.previous &&
      this.previous !== s.fen &&
      firstTurn(s.fen) &&
      (!firstTurn(this.previous) || s.fen.split(" ")[1] === "w") &&
      (!clock || clock.left >= clock.initial * 0.9);
    if (match !== this.match || newOpening) {
      this.best = false;
      this.set({ score: null, recent: [] });
    }
    if (clock && clock.left < 5000) this.best = true;
    this.match = match;
    this.previous = s.fen;
    if (before !== this.best) {
      this.set({ average: this.settings().averageMove, lowTime: this.best });
      if (!this.locked && this.view.preferences.averageMove) this.reset();
    }
  }
  private inspect() {
    const p = this.settings();
    const pending = p.autoNewMatch && location.hostname.endsWith("chess.com") ? pendingArena() : null;
    if (this.resume) {
      if (
        pending ||
        (location.hostname.endsWith("lichess.org") &&
          returning() &&
          p.autoPlay &&
          (p.autoNewMatch || p.autoRematch))
      )
        this.start();
      this.resume = false;
    }
    if (!this.view.running || this.pending) return;
    if (
      pending?.stage === "lobby" &&
      pending.arena &&
      location.pathname === "/play/arena/" + pending.arena.legacyId
    ) {
      this.reset();
      this.set({ notice: "Joining…" });
      this.run(async (signal) => {
        try {
          await join(pending.arena!, signal, p.humanize);
        } catch (e) {
          if (!signal.aborted) forget();
          throw e;
        }
      }, true);
      return;
    }
    const snap = this.positions.read();
    if (
      pending &&
      snap &&
      pending.path !== location.pathname &&
      !location.pathname.startsWith("/play/arena/")
    ) {
      entered(pending.arena);
      this.match = "";
    } else if (
      p.autoNewMatch &&
      (searching() || (pending?.stage === "queued" && location.pathname.startsWith("/play/arena/")))
    ) {
      if (this.view.notice !== "Queued") {
        this.reset();
        this.set({ notice: "Queued" });
      }
      return;
    }
    if (snap) this.observe(snap);
    if (this.locked) return;
    const action = follow(p);
    if (action) {
      const { button, kind } = action;
      const result = location.pathname + ":" + snap?.fen;
      if (this.handled.has(button) || (kind === "arena" && result === this.arenaResult)) return;
      this.reset();
      this.handled.add(button);
      this.set({ notice: "Waiting…" });
      if (kind === "arena") this.arenaResult = result;
      this.run(async (signal) => {
        if (kind === "arena") {
          const path = location.pathname;
          await switchArena(
            signal,
            (notice) => this.set({ notice }),
            p.humanize,
            () => {
              const fresh = this.positions.read();
              return !!fresh && (location.pathname !== path || fresh.fen !== snap?.fen);
            },
          );
        } else if (!(await trigger(action, p, signal))) this.handled.delete(button);
        if (!signal.aborted) this.match = "";
      }, true);
      return;
    }
    const area = locate();
    const button = p.autoPlay && area?.mode === "chess" && promotion(area);
    if (button && area) {
      if (this.handled.has(button)) return;
      this.reset();
      this.handled.add(button);
      this.run(async (signal) => {
        this.set({ notice: "Promoting…" });
        await choosePiece(button, signal, this.settings().humanize);
        await pause(300, signal);
      }, true);
      return;
    }
    if (!snap) {
      if (this.sample || this.confirmed) this.reset();
      if (this.view.notice !== "Waiting…") this.set({ notice: "Waiting…", thinking: false });
      return;
    }
    if (this.confirmed === snap.key) return;
    if (this.sample !== snap.key) {
      this.reset();
      this.since = Date.now();
      this.sample = snap.key;
      this.set({ notice: "Reading…", problem: false });
      this.schedule();
      return;
    }
    this.confirmed = snap.key;
    this.set({ side: snap.player });
    this.arenaResult = "";
    this.run((signal) =>
      takeTurn({
        snapshot: snap,
        signal,
        since: this.since,
        prefs: this.settings,
        clock: () => this.clocks.sampleClock(snap),
        current: () => this.positions.read(),
        suggest: (san, notice) => {
          if (!signal.aborted)
            this.set({ recent: remember(this.view.recent, snap.fen, san), thinking: false, notice });
        },
        render: (patch) => {
          if (!signal.aborted) this.set(patch);
        },
        lock: (busy) => {
          if (!signal.aborted) this.locked = busy;
        },
      }),
    );
  }
  dispose() {
    this.disposed = true;
    this.observer.disconnect();
    clearInterval(this.timer);
    clearInterval(this.beat);
    cancelAnimationFrame(this.frame);
    this.reset();
  }
}
