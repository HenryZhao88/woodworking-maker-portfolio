"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { normalHome } from "@/lib/site";
import shared from "../entry.module.css";
import styles from "./fun.module.css";

import { chapters } from "@/components/embers/timeline";

const chapterNumber = (index: number) => String(index + 1).padStart(2, "0");

export function ChapterNav({ current }: { current?: number }) {
  const [active, setActive] = useState(0);
  const cinematic = current !== undefined;
  const chapter = current ?? active;
  const menu = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const sections = chapters.map(({ id }) => document.getElementById(id));
    const index = menu.current!;
    const wide = window.matchMedia("(min-width: 1120px) and (min-height: 600px)");
    let showIndex: boolean | undefined;
    let frame = 0;
    const update = () => {
      frame = 0;
      const readingLine = window.innerHeight * 0.43;
      const atEnd = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
      const current = sections.findLastIndex(
        (section) => section && section.getBoundingClientRect().top <= readingLine,
      );
      setActive(atEnd ? chapters.length - 1 : Math.max(0, current));
      const atIntro = window.scrollY < 40;
      const expand = wide.matches && (cinematic || atIntro);
      if (expand !== showIndex) {
        showIndex = expand;
        index.open = expand;
      }
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      cancelAnimationFrame(frame);
    };
  }, [cinematic]);

  function closeOnEscape(event: KeyboardEvent<HTMLDetailsElement>) {
    if (event.key !== "Escape" || !menu.current?.open) return;
    menu.current.open = false;
    menu.current.querySelector("summary")?.focus();
  }

  return (
    <header className={styles.bar} data-intro={cinematic || chapter === 0}>
      <Link href="/" className={shared.author} aria-label="Henry Zhao, choose a version">
        <span>Henry Zhao</span>
      </Link>
      <div
        className={styles.progress}
        role="group"
        aria-label={`Chapter ${chapter + 1} of ${chapters.length}, ${chapters[chapter].label}`}
      >
        {chapterNumber(chapter)} <span>/</span> <span>{String(chapters.length).padStart(2, "0")}</span>
      </div>
      <div className={styles.barActions}>
        <Link href={normalHome} prefetch={false} className={styles.normalLink}>
          Normal
        </Link>
        <details ref={menu} className={styles.chapterMenu} onKeyDown={closeOnEscape}>
          <summary>
            Chapters <span aria-hidden>＋</span>
          </summary>
          <nav aria-label="Chapters">
            {chapters.map(({ id, label }, index) => (
              <a
                key={id}
                href={`#${id}`}
                aria-current={index === chapter ? "location" : undefined}
                onClick={() => {
                  if (
                    menu.current &&
                    (!cinematic || !matchMedia("(min-width: 1120px) and (min-height: 600px)").matches)
                  )
                    menu.current.open = false;
                  document.getElementById(id)?.focus({ preventScroll: true });
                }}
              >
                <span aria-hidden>{chapterNumber(index)}</span>
                {label}
              </a>
            ))}
          </nav>
        </details>
      </div>
    </header>
  );
}
