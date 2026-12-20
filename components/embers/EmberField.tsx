"use client";

import { createContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { TourFrame } from "./timeline";
import { markFunScene } from "./funBoot";
import styles from "./field.module.css";

export const FlightContext = createContext<{ current: TourFrame | null } | null>(null);

export function EmberField({ children }: { children: ReactNode }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const cursor = useRef<HTMLDivElement>(null);
  const tour = useRef<TourFrame | null>(null);
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    const element = canvas.current!;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let dispose: (() => void) | undefined;
    let active = true;
    const scene = import("./scene");
    function init() {
      scene.then(({ mountScene }) => {
        if (!active) return;
        dispose?.();
        dispose = mountScene(element, motion.matches, tour, setEnabled);
        if (!dispose) {
          // No WebGL: the text journal shows instead, so the loader has nothing to wait for.
          setEnabled(false);
          markFunScene();
        }
      });
    }
    motion.addEventListener("change", init);
    init();
    return () => {
      active = false;
      motion.removeEventListener("change", init);
      dispose?.();
    };
  }, []);

  useEffect(() => {
    const ring = cursor.current!;
    function hide() {
      ring.hidden = true;
    }
    function follow(event: PointerEvent) {
      if (
        event.pointerType !== "mouse" ||
        !(event.target instanceof Element) ||
        !ring.parentElement?.contains(event.target) ||
        event.target.closest("a,button,summary")
      ) {
        hide();
        return;
      }
      ring.hidden = false;
      ring.style.transform = `translate3d(${event.clientX}px,${event.clientY}px,0)`;
    }
    window.addEventListener("pointermove", follow);
    document.documentElement.addEventListener("pointerleave", hide);
    window.addEventListener("blur", hide);
    return () => {
      window.removeEventListener("pointermove", follow);
      document.documentElement.removeEventListener("pointerleave", hide);
      window.removeEventListener("blur", hide);
    };
  }, []);

  return (
    <>
      <div className={styles.backdrop} aria-hidden>
        <canvas ref={canvas} />
      </div>
      <div ref={cursor} data-cursor className={styles.cursor} aria-hidden hidden />
      <FlightContext.Provider value={enabled ? tour : null}>{children}</FlightContext.Provider>
    </>
  );
}
