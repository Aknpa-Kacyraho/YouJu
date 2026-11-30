"use client";

import { useEffect } from "react";

const REVEAL_SELECTOR = "[data-reveal]";

/**
 * Progressive reveal for home sections.
 *
 * Content is visible by default (no JS, no attribute, no hidden state), so a
 * failed or disabled script never hides the page. Only elements that are
 * currently below the viewport are marked `pending`; everything already on
 * screen is marked `shown` immediately, which avoids any first-paint flash.
 */
export function RevealRoot() {
  useEffect(() => {
    const nodes = Array.from(
      document.querySelectorAll<HTMLElement>(REVEAL_SELECTOR),
    );
    if (nodes.length === 0) {
      return;
    }

    const prefersReducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    if (prefersReducedMotion || typeof IntersectionObserver === "undefined") {
      for (const node of nodes) {
        node.dataset.revealState = "shown";
      }
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) {
            continue;
          }
          const target = entry.target as HTMLElement;
          target.dataset.revealState = "shown";
          observer.unobserve(target);
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.08 },
    );

    const viewportHeight = window.innerHeight;
    for (const node of nodes) {
      const rect = node.getBoundingClientRect();
      const alreadyVisible =
        rect.top < viewportHeight * 0.92 && rect.bottom > 0;

      if (alreadyVisible) {
        node.dataset.revealState = "shown";
      } else {
        node.dataset.revealState = "pending";
        observer.observe(node);
      }
    }

    return () => observer.disconnect();
  }, []);

  return null;
}
