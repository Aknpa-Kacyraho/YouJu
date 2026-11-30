"use client";

import { useEffect } from "react";

/**
 * A very soft pointer-follow glow. Desktop only, composited transform only,
 * and completely disabled for coarse pointers or reduced motion.
 */
export function CursorGlow() {
  useEffect(() => {
    if (
      window.matchMedia("(pointer: coarse)").matches ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }

    const el = document.querySelector<HTMLElement>(".hub-cursor-glow");
    if (!el) return;

    let frame = 0;
    let x = window.innerWidth / 2;
    let y = window.innerHeight * 0.25;

    const render = () => {
      frame = 0;
      el.style.transform = `translate3d(${x - 320}px, ${y - 320}px, 0)`;
      el.dataset.active = "true";
    };

    const onMove = (event: PointerEvent) => {
      x = event.clientX;
      y = event.clientY;
      if (!frame) frame = window.requestAnimationFrame(render);
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  return <div className="hub-cursor-glow" aria-hidden="true" />;
}
