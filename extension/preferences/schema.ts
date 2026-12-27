import { getEngine, type EngineId } from "../search/catalog";

export interface PanelPosition {
  top: string;
  left?: string;
  right?: string;
}
export interface Settings {
  engine: EngineId;
  depth: number;
  lines: number;
  autoPlay: boolean;
  dynamicDelay: boolean;
  autoPlayDelay: number;
  autoNewMatch: boolean;
  autoRematch: boolean;
  averageMove: boolean;
  humanize: boolean;
  dynamicSpeed: boolean;
  animationSpeed: number;
  mistakeProbability: number;
  mistakeKeep: number;
  panelPos: PanelPosition;
}

export const DEFAULT_SETTINGS: Settings = {
  engine: "lozza-2",
  depth: 7,
  lines: 10,
  autoPlay: true,
  dynamicDelay: true,
  autoPlayDelay: 2500,
  autoNewMatch: true,
  autoRematch: false,
  averageMove: true,
  humanize: true,
  dynamicSpeed: false,
  animationSpeed: 3,
  mistakeProbability: 25,
  mistakeKeep: 2,
  panelPos: { top: "10px", right: "10px" },
};

export const delayChoices = [0, 1000, 2500, 5000, 10000, 30000, 60000, 120000] as const;

export const limits = {
  depth: [1, 30, 1],
  lines: [1, 10, 1],
  animationSpeed: [1, 10, 1],
  mistakeProbability: [0, 100, 5],
  mistakeKeep: [0, 5, 0.5],
} as const;

type ToggleKey = { [K in keyof Settings]: Settings[K] extends boolean ? K : never }[keyof Settings];
export type { ToggleKey };
export type RangeKey = keyof typeof limits;

function pixel(value: unknown) {
  return typeof value === "string" && /^\d+(\.\d+)?px$/.test(value) && Number.isFinite(parseFloat(value))
    ? value
    : "10px";
}

export function normalizeSettings(raw: unknown): Settings {
  const source = raw && typeof raw === "object" ? (raw as Partial<Settings>) : {};
  const toggle = (key: ToggleKey) => (typeof source[key] === "boolean" ? source[key] : DEFAULT_SETTINGS[key]);
  const range = (key: RangeKey) => {
    const value = source[key];
    if (typeof value !== "number" || !Number.isFinite(value)) return DEFAULT_SETTINGS[key];
    const [min, max, step] = limits[key];
    return Math.max(min, Math.min(max, Math.round(value / step) * step));
  };
  const delay = source.autoPlayDelay;
  const pos = source.panelPos;
  return {
    engine: getEngine(source.engine).id,
    panelPos: {
      top: pixel(pos?.top),
      ...(pos?.left !== undefined ? { left: pixel(pos.left) } : { right: pixel(pos?.right) }),
    },
    depth: range("depth"),
    lines: range("lines"),
    autoPlayDelay:
      typeof delay === "number" && Number.isFinite(delay)
        ? delayChoices.reduce(
            (best, option) => (Math.abs(option - delay) < Math.abs(best - delay) ? option : best),
            delayChoices[0],
          )
        : DEFAULT_SETTINGS.autoPlayDelay,
    mistakeProbability: range("mistakeProbability"),
    mistakeKeep: range("mistakeKeep"),
    humanize: toggle("humanize"),
    dynamicSpeed: toggle("dynamicSpeed"),
    animationSpeed: range("animationSpeed"),
    autoPlay: toggle("autoPlay"),
    averageMove: toggle("averageMove"),
    autoRematch: toggle("autoRematch"),
    autoNewMatch: toggle("autoNewMatch"),
    dynamicDelay: toggle("dynamicDelay"),
  };
}
