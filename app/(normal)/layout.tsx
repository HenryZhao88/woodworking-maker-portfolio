import type { ReactNode } from "react";
import type { Viewport } from "next";
import { DevEditor } from "@/components/DevEditor";
import { LightboxProvider } from "@/components/Lightbox";
import { Loader } from "@/components/Loader";
import { Nav } from "@/components/Nav";
import { QualityGate } from "@/components/QualityGate";
import { SmoothScroll } from "@/components/SmoothScroll";
import { SceneCanvas } from "@/components/gl/SceneCanvas";
import { SceneDriver } from "@/components/gl/SceneDriver";
import { RouteTransitionProvider } from "@/components/transitions/RouteTransition";

export const viewport: Viewport = { themeColor: "#0e0b08" };

export default function NormalLayout({ children }: { children: ReactNode }) {
  return (
    <SmoothScroll>
      <QualityGate />
      <Loader />
      <SceneCanvas />
      <SceneDriver />
      <RouteTransitionProvider>
        <LightboxProvider>
          <Nav />
          {children}
        </LightboxProvider>
        <DevEditor />
      </RouteTransitionProvider>
    </SmoothScroll>
  );
}
