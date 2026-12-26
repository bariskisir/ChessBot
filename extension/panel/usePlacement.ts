import { useRef, useState, type CSSProperties, type PointerEvent } from "react";
import type { PanelPosition } from "../preferences/schema";
export function usePlacement(saved: PanelPosition, save: (pos: PanelPosition) => void) {
  const box = useRef<HTMLDivElement>(null);
  const offset = useRef<{ x: number; y: number }>(null);
  const [draft, setDraft] = useState<PanelPosition>();
  const pos = draft ?? saved;
  const start = (e: PointerEvent<HTMLElement>) => {
    if (!box.current || e.button !== 0 || (e.target as HTMLElement).closest("button")) return;
    const rect = box.current.getBoundingClientRect();
    offset.current = { x: e.clientX - rect.x, y: e.clientY - rect.y };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent<HTMLElement>) => {
    if (!offset.current || !box.current) return;
    const x = Math.max(0, Math.min(innerWidth - box.current.offsetWidth, e.clientX - offset.current.x));
    const y = Math.max(0, Math.min(innerHeight - box.current.offsetHeight, e.clientY - offset.current.y));
    setDraft({ left: x + "px", top: y + "px" });
  };
  const end = () => {
    offset.current = null;
    if (draft) save(draft);
    setDraft(undefined);
  };
  return {
    box,
    anchored: pos.left !== undefined,
    style: { "--bot-y": pos.top, "--bot-x": pos.left, "--bot-right": pos.right } as CSSProperties,
    drag: { onPointerDown: start, onPointerMove: move, onLostPointerCapture: end },
  };
}
