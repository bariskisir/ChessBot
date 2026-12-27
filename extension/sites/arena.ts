import { pause } from "../platform/messages";
import { readState, removeState, writeState } from "../platform/state";
import { clickElement } from "./gesture";

type Arena = { legacyId: string; id: string; category: string; end: number };
type Data = Record<string, unknown>;
function object(v: unknown): Data {
  return v && typeof v === "object" ? (v as Data) : {};
}
function decode(entry: unknown): Arena | null {
  const { id, legacyId, timeClass, endsAt } = object(entry);
  const category = String(timeClass)
    .toLowerCase()
    .replace(/^time_class_/, "");
  const end = Date.parse(String(endsAt));
  if (
    typeof legacyId !== "string" ||
    !/^\d{1,20}$/.test(legacyId) ||
    typeof id !== "string" ||
    !id ||
    !["bullet", "blitz", "rapid", "daily"].includes(category) ||
    !Number.isFinite(end)
  )
    return null;
  return { legacyId, id, category, end };
}
export function longest(items: unknown, previous?: Arena | null, now = Date.now()) {
  let chosen: Arena | undefined;
  if (!Array.isArray(items)) return;
  for (const item of items) {
    const record = object(item);
    const arena = decode(record);
    if (!arena || arena.end <= now || arena.category !== (previous?.category ?? "blitz")) continue;
    if (previous && (previous.legacyId === arena.legacyId || previous.id === arena.id)) continue;
    if (
      record.status !== "TOURNAMENT_STATUS_IN_PROGRESS" ||
      record.type !== "TOURNAMENT_TYPE_ARENA" ||
      record.variant !== "VARIANT_CHESS" ||
      record.joinable !== true ||
      !(Date.parse(String(record.startsAt)) <= now)
    )
      continue;
    if (["verified", "titled", "realName", "private", "proctor", "rules"].some((k) => record[k] === true))
      continue;
    if (!chosen || chosen.end < arena.end) chosen = arena;
  }
  return chosen;
}
async function service(
  method: "GetTournament" | "GetMyTournaments" | "ListTournaments",
  data: object,
  signal: AbortSignal,
) {
  const path =
    method === "ListTournaments"
      ? "tournaments-list/chesscom.tournament_list.v1.TournamentListService"
      : "tournaments/chesscom.tournaments.v1.TournamentService";
  const response = await fetch("/service/" + path + "/" + method, {
    method: "POST",
    body: JSON.stringify(data),
    signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
    headers: { "content-type": "application/json", "connect-protocol-version": "1" },
  });
  if (!response.ok) throw Error("Arena service unavailable");
  return object(await response.json());
}

async function identify(signal: AbortSignal) {
  const link = document.querySelector<HTMLAnchorElement>(
    '.game-over-arena-button-component a[href*="/arena/"],.game-over-modal-component a[href*="/arena/"],.board-modal-component a[href*="/arena/"]',
  );
  let tournamentId = /\/play\/arena\/(\d+)/.exec(location.pathname + " " + (link?.pathname ?? ""))?.[1];
  if (!tournamentId) {
    const { tournaments } = await service("GetMyTournaments", {}, signal);
    if (!Array.isArray(tournaments)) return null;
    const active = tournaments.filter((t) => object(t).type === "TOURNAMENT_TYPE_ARENA");
    if (active.length !== 1) return null;
    const complete = decode(active[0]);
    if (complete) return complete;
    tournamentId = String(object(active[0]).legacyId);
  }
  if (!/^\d{1,20}$/.test(tournamentId)) return null;
  return decode((await service("GetTournament", { tournamentId }, signal)).tournament);
}

function shown(node: HTMLElement) {
  return node.checkVisibility({ checkVisibilityCSS: true }) && node.getClientRects().length > 0;
}
function labelOf(node: HTMLElement) {
  return (node.innerText || node.textContent || "").trim() || node.getAttribute("aria-label") || "";
}
export function visible(selector: string, label?: RegExp) {
  return Array.from(document.querySelectorAll<HTMLElement>(selector)).find(
    (node) =>
      shown(node) &&
      !node.matches(":disabled,[aria-disabled=true],[data-disabled=true],[data-loading=true]") &&
      (!label || label.test(labelOf(node))),
  );
}
const arenaKey = "arena";
const metaKey = "match";
export const clearQueue = () => void removeState(arenaKey);
export const nextArena = () =>
  visible(
    '[data-cy="next-arena-game-button"],.game-over-arena-button-component button:not(.game-over-arena-button-finding)',
    /^(?!.*(finding|cancel))/i,
  ) ??
  visible(
    '.new-game-buttons-component button:has([data-glyph="game-type-arena"])',
    /^(?!.*(finding|cancel))/i,
  ) ??
  visible("button", /^next arena game$/i);
export const searching = () =>
  !!visible(".arena-footer-component button", /^cancel$/i) ||
  Array.from(document.querySelectorAll<HTMLElement>(".game-over-arena-button-finding")).some(shown) ||
  Array.from(
    document.querySelectorAll<HTMLElement>(
      ".game-over-arena-button-component button,.new-game-buttons-component button",
    ),
  ).some((el) => shown(el) && /\bfinding\b|^cancel$/i.test(labelOf(el)));
export const resultShown = () =>
  !!nextArena() ||
  Array.from(
    document.querySelectorAll<HTMLElement>(
      ".game-over-arena-button-component,.game-over-modal-component,.game-over-modal-shell-container,.new-game-buttons-component button,wc-simple-move-list .result-row,wc-simple-move-list .game-result",
    ),
  ).some(shown);
async function record(stage: "lobby" | "queued", arena: Arena | null, fen: string | null = null) {
  await writeState(
    arenaKey,
    JSON.stringify({ path: location.pathname, stage, arena, fen, created: Date.now() }),
  );
}
export function pendingArena() {
  try {
    const data = JSON.parse(readState(arenaKey) ?? "null");
    if (data && Date.now() - data.created < 600000 && ["lobby", "queued"].includes(data.stage))
      return {
        path: String(data.path ?? ""),
        stage: data.stage as "lobby" | "queued",
        arena: (data.arena ?? null) as Arena | null,
        fen: typeof data.fen === "string" ? data.fen : null,
      };
  } catch {}
  return null;
}
export function entered(arena: Arena | null) {
  clearQueue();
  if (arena) void writeState(metaKey, JSON.stringify({ arena, path: location.pathname }));
}

export type ArenaOutcome = "queued" | "arrived" | "switched";

export async function switchArena(
  signal: AbortSignal,
  notify: (text: string) => void,
  humanized: boolean,
  arrived: (clicked: boolean) => boolean,
  options?: {
    fromFen?: string | null;
    startAttempt?: number;
    speed?: number;
    onAttempt?: (attempt: number) => void;
  },
): Promise<ArenaOutcome> {
  let previous: Arena | null = null;
  try {
    const stored = JSON.parse(readState(metaKey) ?? "null");
    if (stored?.path === location.pathname) previous = stored.arena;
  } catch {}
  const startAttempt = Math.max(1, options?.startAttempt ?? 1);
  const settle =
    startAttempt > 1
      ? 1200 + (humanized ? Math.random() * 600 : 0)
      : humanized
        ? 400 + Math.random() * 400
        : 0;
  if (settle > 0) {
    const ready = Date.now() + settle;
    while (Date.now() < ready) {
      signal.throwIfAborted();
      if (searching()) return "queued";
      if (arrived(false)) return "arrived";
      await pause(Math.min(100, ready - Date.now()), signal);
    }
  }
  let clicked = false;
  for (let i = startAttempt; i <= 3; i++) {
    signal.throwIfAborted();
    if (searching()) return "queued";
    if (arrived(clicked)) return "arrived";
    const button = nextArena();
    if (button) {
      await record("queued", previous, options?.fromFen ?? null);
      options?.onAttempt?.(i);
      notify(`Arena ${i}/3`);
      clicked = true;
      await clickElement(button, humanized, signal, options?.speed ?? 3);
    }
    const end = Date.now() + 3000 + (humanized ? Math.random() * 500 : 0);
    while (Date.now() < end) {
      signal.throwIfAborted();
      if (searching()) return "queued";
      if (arrived(clicked)) return "arrived";
      await pause(Math.min(150, end - Date.now()), signal);
    }
  }
  if (searching()) return "queued";
  if (arrived(clicked)) return "arrived";
  clearQueue();
  previous = (await identify(signal).catch(() => previous)) ?? previous;
  while (!searching() && !arrived(clicked)) {
    signal.throwIfAborted();
    notify("Finding arena");
    const result = await service(
      "ListTournaments",
      { include: ["TOURNAMENT_INCLUDE_TYPE_UNSPECIFIED", "TOURNAMENT_INCLUDE_TYPE_RCN_ARENA"] },
      signal,
    );
    const chosen = longest(result.tournaments, previous);
    signal.throwIfAborted();
    if (searching()) return "queued";
    if (arrived(clicked)) return "arrived";
    if (chosen) {
      await record("lobby", chosen);
      location.assign("/play/arena/" + chosen.legacyId);
      return "switched";
    }
    await pause(30000, signal);
  }
  return searching() ? "queued" : "arrived";
}
export async function join(arena: Arena, signal: AbortSignal, humanized = true, speed = 3) {
  const timeout = Date.now() + 20000;
  let joined = false,
    tries = 0,
    next = 0;
  while (Date.now() < timeout && Date.now() < arena.end) {
    signal.throwIfAborted();
    if (searching()) {
      await record("queued", arena);
      return;
    }
    const button = visible(".arena-footer-component button", /^join$/i);
    const play = visible(".arena-footer-component button", /^next game$/i);
    if (button && !joined) {
      joined = true;
      await clickElement(button, humanized, signal, speed);
    } else if (play && Date.now() >= next && tries < 3) {
      await record("queued", arena);
      await clickElement(play, humanized, signal, speed);
      next = Date.now() + 3000 + (humanized ? Math.random() * 500 : 0);
      tries++;
    }
    if (!location.pathname.startsWith("/play/arena/")) return;
    await pause(200, signal);
  }
  throw Error("Arena unavailable");
}
