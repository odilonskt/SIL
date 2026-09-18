"use client";

import { flushSync } from "react-dom";

const DEFAULT_DURATION = 400;

/**
 * Troca de tema com uma revelação circular suave (View Transitions API),
 * partindo do elemento que disparou a troca — mesma técnica do
 * AnimatedThemeToggler (Magic UI), extraída aqui pra ser reutilizável por
 * qualquer UI de tema (toggle binário, dropdown de 3 opções, etc.).
 * Sem suporte do navegador, cai de volta pra troca instantânea.
 */
export function runThemeTransition(
  origin: HTMLElement | null,
  applyTheme: () => void,
  duration = DEFAULT_DURATION,
) {
  if (typeof document.startViewTransition !== "function") {
    applyTheme();
    return;
  }

  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  let x = viewportWidth / 2;
  let y = viewportHeight / 2;
  if (origin) {
    const { top, left, width, height } = origin.getBoundingClientRect();
    x = left + width / 2;
    y = top + height / 2;
  }

  const maxRadius = Math.hypot(
    Math.max(x, viewportWidth - x),
    Math.max(y, viewportHeight - y),
  );
  const toRadius = (r: number) =>
    `${(r / (Math.hypot(viewportWidth, viewportHeight) / Math.SQRT2)) * 100}%`;
  const toX = (v: number) => `${(v / viewportWidth) * 100}%`;
  const toY = (v: number) => `${(v / viewportHeight) * 100}%`;
  const clipPath: [string, string] = [
    `circle(0% at ${toX(x)} ${toY(y)})`,
    `circle(${toRadius(maxRadius)} at ${toX(x)} ${toY(y)})`,
  ];

  const root = document.documentElement;
  root.dataset.magicuiThemeVt = "active";
  root.style.setProperty("--magicui-theme-toggle-vt-duration", `${duration}ms`);
  root.style.setProperty("--magicui-theme-vt-clip-from", clipPath[0]);

  const cleanup = () => {
    delete root.dataset.magicuiThemeVt;
    root.style.removeProperty("--magicui-theme-toggle-vt-duration");
    root.style.removeProperty("--magicui-theme-vt-clip-from");
  };

  const transition = document.startViewTransition(() => flushSync(applyTheme));
  transition.finished.finally(cleanup).catch(() => {});
  transition.ready
    .then(() => {
      document.documentElement.animate(
        { clipPath },
        {
          duration,
          easing: "ease-in-out",
          fill: "forwards",
          pseudoElement: "::view-transition-new(root)",
        },
      );
    })
    .catch(() => {});
}
