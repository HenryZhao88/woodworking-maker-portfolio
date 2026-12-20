"use client";
import { useEffect, useState } from "react";
import { LoaderBoard } from "@/components/LoaderBoard";
import { FUN_KEYS, finishFunBoot, funGate, funStats, isFunBootDone, markFun } from "./funBoot";

/**
 * The Fun version's first-visit loader: the Normal site's ASCII fire board, burning red-hot, held until
 * the ember scene and the whole flight are built (see funBoot). Shown once per visit.
 */
export function FunLoader() {
  const [firstVisit] = useState(() => !isFunBootDone());
  return firstVisit ? <FunBoot /> : null;
}

const SCROLL_KEYS = new Set([" ", "PageDown", "PageUp", "ArrowDown", "ArrowUp", "Home", "End"]);

function FunBoot() {
  const [mounted, setMounted] = useState(true);
  const [gate] = useState(funGate);

  useEffect(() => {
    document.fonts.ready.then(() => markFun("fonts"));
  }, []);

  // Hold the page still while loading, without hiding the scrollbar (that would shift the layout).
  useEffect(() => {
    if (!mounted) return;
    const block = (e: Event) => e.preventDefault();
    const keys = (e: KeyboardEvent) => SCROLL_KEYS.has(e.key) && e.preventDefault();
    window.addEventListener("wheel", block, { passive: false });
    window.addEventListener("touchmove", block, { passive: false });
    window.addEventListener("keydown", keys);
    return () => {
      window.removeEventListener("wheel", block);
      window.removeEventListener("touchmove", block);
      window.removeEventListener("keydown", keys);
    };
  }, [mounted]);

  if (!mounted) return null;
  return (
    <LoaderBoard
      gate={gate}
      steps={FUN_KEYS.length}
      warmupMs={() => funStats.warmupFrameMs}
      finish={finishFunBoot}
      onGone={() => setMounted(false)}
      palette="inferno"
    />
  );
}
