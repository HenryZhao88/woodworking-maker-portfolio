"use client";
import { createReadinessGate } from "@/lib/loader";

/**
 * What "ready" means for the Fun version: fonts, the ember scene's first frame, the whole flight built
 * (photos loaded and uploaded, every shader compiled, including scenes far down the page) and a few
 * warm-up frames measured, so nothing hitches once the loader opens.
 */
export const FUN_KEYS = ["fonts", "scene", "tour", "warmup"] as const;
export type FunKey = (typeof FUN_KEYS)[number];

let gate: ReturnType<typeof createReadinessGate> | null = null;
export function funGate() {
  if (!gate) gate = createReadinessGate([...FUN_KEYS]);
  return gate;
}
export const markFun = (key: FunKey) => funGate().mark(key);
/** Nothing more will arrive (no WebGL, or reduced motion): stop waiting on the scene. */
export const markFunScene = () => (["scene", "tour", "warmup"] as const).forEach(markFun);

export const funStats: { warmupFrameMs?: number } = {};

let done = false;
export const isFunBootDone = () => done;
export function finishFunBoot() {
  if (done) return;
  done = true;
  document.documentElement.setAttribute("data-fun-loader-done", "");
}
