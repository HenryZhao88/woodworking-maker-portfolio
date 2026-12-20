"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { getImageProps } from "next/image";
import { projects } from "@/content/projects";
import { otherRoutes, sitePreloads } from "@/lib/preload";
import { LoaderBoard } from "@/components/LoaderBoard";
import { useLenis } from "@/components/SmoothScroll";
import { useScene } from "@/components/gl/sceneStore";
import { BOOT_KEYS, bootGate, bootStats, finishBoot, isBootDone, markBoot } from "@/components/bootGate";

function measureFrames(n: number): Promise<number> {
  return new Promise((resolve) => {
    const times: number[] = [];
    let last = performance.now();
    const f = (now: number) => {
      times.push(now - last);
      last = now;
      if (times.length > n) resolve(times.slice(1).reduce((a, b) => a + b, 0) / n);
      else requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  });
}

/**
 * First-visit loader. Waits for real readiness (fonts, every photo on this page decoded, every photo
 * and route of the other pages prefetched, WebGL compiled with textures uploaded, warm-up frames) plus a
 * hardware-scaled minimum, never longer than the hard cap (see LoaderBoard). Not shown again on
 * client-side navigation.
 */
export function Loader() {
  const [firstVisit] = useState(() => !isBootDone());
  return firstVisit ? <BootLoader /> : null;
}

function BootLoader() {
  const [mounted, setMounted] = useState(true);
  const [gate] = useState(bootGate);
  const tier = useScene((s) => s.tier);
  const lenis = useLenis();
  const router = useRouter();
  const siteFrac = useRef(0); // share of other pages' photos fetched

  // Hold the page still while loading.
  useEffect(() => {
    if (!mounted) return;
    lenis?.stop();
    return () => lenis?.start();
  }, [lenis, mounted]);

  // Fonts + images (Photo renders loading="eager", so every photo is already downloading).
  useEffect(() => {
    document.fonts.ready.then(() => markBoot("fonts"));
    const imgs = [...document.querySelectorAll<HTMLImageElement>("main img")];
    Promise.all(imgs.map((img) => img.decode().catch(() => undefined))).then(() => markBoot("images"));
  }, []);

  // The rest of the site: other pages' code/data and every photo they show, at the exact size they'll
  // request (same srcset + sizes as the page), so visiting them later is served from cache.
  useEffect(() => {
    const path = window.location.pathname;
    otherRoutes(projects, path).forEach((r) => router.prefetch(r));
    const list = sitePreloads(projects, path);
    if (!list.length) {
      markBoot("site");
      return;
    }
    let settled = 0;
    const keep: HTMLImageElement[] = [];
    Promise.all(
      list.map(({ src, width, height, sizes }) => {
        const { props } = getImageProps({ src, width, height, sizes, alt: "" });
        const img = new Image();
        keep.push(img);
        if (props.sizes) img.sizes = props.sizes;
        if (props.srcSet) img.srcset = props.srcSet;
        img.src = props.src;
        return img
          .decode()
          .catch(() => undefined)
          .finally(() => (siteFrac.current = ++settled / list.length));
      })
    ).then(() => markBoot("site"));
  }, [router]);

  // Without WebGL there is nothing to compile: measure plain frames instead.
  useEffect(() => {
    if (tier !== "fallback") return;
    markBoot("gl");
    measureFrames(10).then((ms) => {
      bootStats.warmupFrameMs = ms;
      markBoot("warmup");
    });
  }, [tier]);

  if (!mounted) return null;
  return (
    <LoaderBoard
      gate={gate}
      steps={BOOT_KEYS.length}
      partial={() => (gate.isDone("site") ? 0 : siteFrac.current)}
      warmupMs={() => bootStats.warmupFrameMs}
      finish={finishBoot}
      onGone={() => setMounted(false)}
    />
  );
}
