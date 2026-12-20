"use client";
import { useEffect, useRef } from "react";
import { AsciiFire, type FirePalette } from "@/components/AsciiFire";
import { gsap, prefersReducedMotion } from "@/lib/gsap";
import { LOADER_HARD_CAP_MS, minLoaderDuration } from "@/lib/loader";
import styles from "./Loader.module.css";

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

type Gate = { ready: Promise<void>; progress(): number };

/**
 * The loading screen both versions share: an ASCII fire under a split board, a progress readout and a
 * line that fills as the site gets ready. It stays up until `gate` is ready plus a hardware-scaled
 * minimum, never longer than the hard cap, then the board splits along the line. Each version decides
 * what "ready" means; `partial` adds the progress of a step that counts in pieces (0..1 of one step).
 */
export function LoaderBoard({
  gate,
  steps,
  partial,
  warmupMs,
  finish,
  onGone,
  palette = "ember",
}: {
  gate: Gate;
  steps: number;
  partial?: () => number;
  warmupMs: () => number | undefined;
  finish: () => void;
  onGone: () => void;
  palette?: FirePalette;
}) {
  const root = useRef<HTMLDivElement>(null);
  const pctRef = useRef<HTMLSpanElement>(null);
  const barRef = useRef<HTMLSpanElement>(null);
  const fire = useRef(palette === "inferno" ? 0.85 : 0.55); // fire fuel, 0..1
  const props = useRef({ gate, steps, partial, warmupMs, finish, onGone });

  useEffect(() => {
    const { gate, steps, partial, warmupMs, finish, onGone } = props.current;
    if (prefersReducedMotion()) {
      // The CSS already hides the loader; the page is live from the first frame.
      const tl = gsap.timeline({ onComplete: onGone }).call(finish);
      return () => {
        tl.kill();
      };
    }
    const start = fire.current;
    const t0 = performance.now();
    let shown = 0;
    let raf = 0;
    const tick = () => {
      const timeFrac = Math.min(1, (performance.now() - t0) / 2000);
      const done = Math.min(1, gate.progress() + (partial?.() ?? 0) / steps);
      const target = Math.min(0.99, done * 0.7 + timeFrac * 0.3);
      fire.current = start + (1 - start) * shown;
      shown += (target - shown) * 0.08;
      if (pctRef.current) pctRef.current.textContent = String(Math.round(shown * 100)).padStart(2, "0");
      if (barRef.current) barRef.current.style.transform = `scaleX(${shown})`;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    const readyThenMin = gate.ready.then(() => {
      const nav = navigator as Navigator & { deviceMemory?: number };
      const min = minLoaderDuration({ cores: nav.hardwareConcurrency, memoryGB: nav.deviceMemory, warmupFrameMs: warmupMs() });
      return sleep(Math.max(0, min - (performance.now() - t0)));
    });
    let cancelled = false;
    let outro: gsap.core.Timeline | undefined;
    // On a direct visit include navigation and hydration time. A visit from the version
    // chooser gets its own budget, regardless of how long the document has been open.
    const documentUrl = performance.getEntriesByType("navigation")[0]?.name;
    const visitStart = documentUrl && new URL(documentUrl).pathname === window.location.pathname ? 0 : t0;
    const timeLeft = Math.max(0, LOADER_HARD_CAP_MS - (performance.now() - visitStart));
    Promise.race([readyThenMin, sleep(timeLeft)]).then(() => {
      if (cancelled) return;
      cancelAnimationFrame(raf);
      if (pctRef.current) pctRef.current.textContent = "100";
      fire.current = 0; // the fire dies down as the board opens
      const el = root.current!;
      const tl = gsap.timeline({ onComplete: onGone });
      outro = tl;
      tl.to(barRef.current, { scaleX: 1, duration: 0.5, ease: "expo.out" })
        .to(el.querySelector(`.${styles.meta}`), { opacity: 0, y: -10, duration: 0.4, ease: "power2.in" }, "<0.1")
        .call(finish)
        // the board splits along the line
        .to(el.querySelector(`.${styles.top}`), { yPercent: -100, duration: 1.1, ease: "expo.inOut" }, ">-0.05")
        .to(el.querySelector(`.${styles.bottom}`), { yPercent: 100, duration: 1.1, ease: "expo.inOut" }, "<")
        .to(el.querySelector(`.${styles.line}`), { scaleX: 0, opacity: 0, duration: 0.8, ease: "expo.inOut" }, "<0.15");
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      outro?.kill();
    };
  }, []);

  return (
    <div
      ref={root}
      className={styles.loader}
      data-loader
      data-palette={palette}
      role="status"
      aria-label="Loading"
    >
      <div className={styles.top} />
      <div className={styles.bottom}>
        <AsciiFire intensity={fire} palette={palette} className={styles.fire} />
      </div>
      <div className={styles.line}>
        <span ref={barRef} className={styles.bar} />
      </div>
      <div className={styles.meta}>
        <span className={styles.name}>Maker Portfolio</span>
        <span className={styles.pct}>
          <span ref={pctRef}>00</span>
        </span>
        <span className={styles.who}>Henry Zhao</span>
      </div>
    </div>
  );
}
