"use client";

import Link from "next/link";
import { useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { FlightContext } from "@/components/embers/EmberField";
import type { PhotoRef } from "@/components/embers/workshop";
import imageLoader from "@/lib/imageLoader";
import { prepareOpening, type Opening } from "./opening";
import { chapters, duration, photoStops } from "@/components/embers/timeline";
import { getProject } from "@/content/projects";
import { ChapterNav } from "./ChapterNav";
import { ProcessDeck } from "./ProcessDeck";
import styles from "./fun.module.css";
import s from "./flight.module.css";

const spoon = getProject("wooden-spoon")!;
const stages = spoon.process!.stages;
// Every caption is Henry's own writing from the full write-up (content/projects.ts), trimmed to fit.
const stageLines: Record<string, string> = {
  "Layout & Drilling": "The hole removed some of the wood from the middle and gave me a starting point for carving.",
  "Carving the Bowl": "The gouge is a curved chisel, so each tap scooped out a small piece of wood.",
  "Band Saw Cuts": "The two views from my original drawing were finally coming together.",
  "Shaping & Sanding": "This was where most of the time went.",
  Finishing:
    "Up to this point, the wood had looked pale and dusty, so this was the first time I could really see the finished color and grain.",
};
type Scene = { at: number; chapter: number; line: string; kicker?: string };
const scenes: Scene[] = [
  {
    at: 0,
    chapter: 0,
    line: "At the end of September this was a plain rectangular block sitting on my bench. Seven weeks later it was a spoon.",
  },
  {
    at: 2.15,
    chapter: 1,
    line: "I drew the design on grid paper: one view of the spoon from above and one from the side.",
  },
  {
    at: 4,
    chapter: 1,
    line: "Both drawings mattered because I was turning a flat design into something with depth.",
  },
  {
    at: 6.35,
    chapter: 2,
    line: "I started by gluing the grid-paper drawings onto the block. Then I used the drill press to make a round hole where the bowl would go.",
  },
  ...stages.map((stage, i) => ({
    at: photoStops[i],
    chapter: 2,
    line: stageLines[stage.label] ?? stage.caption,
    kicker: `${stage.label}, ${stage.when}`,
  })),
  // In the order it happened: the break while cleaning up the band-saw
  // marks, then the sanding, and the oil last.
  {
    at: 15,
    chapter: 3,
    line: "I pushed too hard with the chisel, and one of the crossbar's wings snapped right off. Luckily, Ms. Bernstein was able to wood-glue it back on for me.",
  },
  {
    at: 16.3,
    chapter: 3,
    line: "Honestly, most of this project was sanding. I got to 1000 grit, although some areas still weren't as smooth as I wanted.",
  },
  {
    at: 17.45,
    chapter: 3,
    line: "Then one coat went on and everything changed. Rings and swirls showed up all over the bowl (along with mistakes 😔) and all the dust from sanding was gone.",
  },
  {
    at: 22,
    chapter: 4,
    line: "I am proud that the finished spoon still follows the design I drew back in September.",
  },
];

export function Flight({ children }: { children: ReactNode }) {
  const driverRef = useContext(FlightContext);
  return (
    <div className={styles.site}>
      {driverRef ? (
        <Journey driverRef={driverRef} />
      ) : (
        <>
          <ChapterNav />
          {children}
        </>
      )}
    </div>
  );
}

function Journey({ driverRef }: { driverRef: NonNullable<React.ContextType<typeof FlightContext>> }) {
  const [index, setIndex] = useState(0);
  const [notes, setNotes] = useState<number | null>(null);
  const [notesPhoto, setNotesPhoto] = useState(0);
  // Finishes the opening animation early (when the notes close mid-flight).
  const opening = useRef<Opening | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const caption = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLElement>(null);
  const scene = scenes[index];
  const stage = photoStops.indexOf(scene.at);
  const end = scene.at === duration;
  useLayoutEffect(() => {
    const element = track.current!;
    const text = caption.current!;
    let current = -1;
    let previous = 0;
    let motion = 0;
    driverRef.current = (position, elapsed) => {
      const rate = Math.abs(position - previous) / Math.max(0.001, elapsed);
      motion = Math.max(motion * Math.exp(-6 * elapsed), Math.min(1, rate * 2));
      if (motion < 0.001) motion = 0;
      previous = position;
      const next = scenes.findLastIndex((item, i) => i === 0 || position >= (item.at + scenes[i - 1].at) / 2);
      if (next !== current) {
        current = next;
        setIndex(next);
      }
      const beat = scenes[next].at;
      const neighbor = scenes[position < beat ? next - 1 : next + 1]?.at ?? beat + 1;
      const distance = Math.min(1, (2 * Math.abs(position - beat)) / Math.abs(neighbor - beat));
      const fade = motion * Math.max(0, (distance - 0.56) / 0.44);
      text.style.opacity = String(1 - fade);
      text.style.filter = fade ? `blur(${fade * 11}px)` : "none";
      text.style.transform = `translateY(${(position < beat ? 1 : -1) * fade * 14}px)`;
      element.style.setProperty("--fraction", String(position / duration));
    };
    // A deep link may have been resolved before the WebGL renderer loaded.
    const requested = chapters.find((ch) => location.hash === "#" + ch.id);
    if (requested) document.getElementById(requested.id)?.scrollIntoView({ behavior: "instant" });
    return () => {
      driverRef.current = null;
    };
  }, [driverRef]);

  function openNotes(initial: number, photo = 0, landing = false) {
    const box = dialog.current;
    if (!box || box.open) return;
    // Render the notes now, so the opening can measure where the photo lands.
    flushSync(() => {
      setNotes(initial);
      setNotesPhoto(photo);
    });
    box.showModal();
    const image = initial >= 0 ? stages[initial].images[photo] : null;
    // Around the photo the camera lands on, or a plain glide when opened from a button.
    opening.current = prepareOpening(
      box,
      landing,
      image && imageLoader({ src: image.src, width: 1080 }),
      image ? image.width / image.height : 1,
    );
    // Tell the camera where to bring the photo: exactly onto the notes' copy of it.
    if (landing) window.dispatchEvent(new CustomEvent("flight:frame", { detail: opening.current.rect }));
  }

  // A click on a photo in the flight opens its notes, on that photo, once the camera lands on it.
  useEffect(() => {
    const pick = (e: Event) => {
      const { stage, photo } = (e as CustomEvent<PhotoRef>).detail;
      openNotes(stage, photo, true);
    };
    const landed = () => opening.current?.play();
    window.addEventListener("flight:photo", pick);
    window.addEventListener("flight:landed", landed);
    return () => {
      window.removeEventListener("flight:photo", pick);
      window.removeEventListener("flight:landed", landed);
    };
  }, []);

  return (
    <>
      <ChapterNav current={scene.chapter} />
      <main
        id="main"
        ref={track}
        className={s.track}
        tabIndex={-1}
        style={{ height: `calc(${duration * 100}svh + 100dvh)` }}
      >
        {chapters.map((ch) => (
          <section
            key={ch.id}
            aria-label={ch.label}
            id={ch.id}
            tabIndex={-1}
            style={{ top: `${ch.at * 100}svh` }}
          />
        ))}
        <div className={s.overlay}>
          <div className={s.meter} aria-hidden />
          {/* No captions on screen: the flight tells it in pictures. Screen readers still get the story. */}
          <div className="sr-only" ref={caption}>
            {index > 0 && <div className={s.kicker}>{scene.kicker ?? chapters[scene.chapter].label}</div>}
            <h1>{scene.line}</h1>
          </div>
          {scene.chapter === 2 && (
            <div className={s.plates} role="group" aria-label="Build photos">
              {stages.map((item, i) => (
                <button
                  key={item.label}
                  aria-label={item.label}
                  title={item.label}
                  type="button"
                  aria-pressed={stage === i}
                  onClick={() => openNotes(i)}
                >
                  {String(i + 1).padStart(2, "0")}
                </button>
              ))}
            </div>
          )}
          {index === 0 && (
            <a className={s.scroll} href="#drawing">
              Scroll ↓
            </a>
          )}
          <div className={s.actions}>
            {scene.chapter === 1 && (
              <button type="button" onClick={() => openNotes(0)}>
                See the plan
              </button>
            )}
            {scene.chapter === 2 && (
              <button type="button" onClick={() => openNotes(Math.max(0, stage))}>
                Build photos
              </button>
            )}
            {scene.chapter === 3 && (
              <button type="button" onClick={() => openNotes(-1)}>
                Closer look
              </button>
            )}
            {end && (
              <Link href="/cutting-board" prefetch={false}>
                Cutting Board · Coming soon
              </Link>
            )}
            <Link href="/wooden-spoon" prefetch={false}>
              {end ? "Wooden Spoon" : "Full project"}
            </Link>
            {end && <a href="#workbench">Begin again ↑</a>}
          </div>
        </div>
        <dialog
          className={s.notes}
          ref={dialog}
          aria-label="Workshop notes"
          onClose={() => {
            opening.current?.finish();
            opening.current = null;
            setNotes(null);
            // Fly the camera back out of the photo it zoomed into.
            window.dispatchEvent(new Event("flight:release"));
          }}
        >
          <button type="button" className={s.close} data-notes-reveal onClick={() => dialog.current?.close()}>
            Close ×
          </button>
          {notes !== null && (notes >= 0 ? <ProcessDeck stages={stages} initial={notes} initialPhoto={notesPhoto} /> : <FinishNotes />)}
        </dialog>
      </main>
    </>
  );
}

function FinishNotes() {
  return (
    <div className={s.details}>
      {[spoon.favorite!, spoon.challenging!, spoon.impression!].map((note) => (
        <div key={note.heading} data-notes-reveal>
          <h2>{note.heading}</h2>
          {note.body.map((p) => (
            <p key={p}>{p}</p>
          ))}
        </div>
      ))}
      <Link href="/wooden-spoon">View all the photographs</Link>
    </div>
  );
}
