"use client";

import Link from "next/link";
import { useRef } from "react";
import styles from "./chooser.module.css";

type Props = {
  href: string;
  label: string;
  note: string;
  tone: "fun" | "normal";
  prefetch?: boolean;
};

/**
 * A pill that leans toward the pointer, floods with color from wherever the pointer came in,
 * drains back out toward wherever it left, and rolls its label over on the way.
 */
export function Pill({ href, label, note, tone, prefetch }: Props) {
  const ref = useRef<HTMLAnchorElement>(null);
  const noteId = `${tone}-note`;

  // Where the pointer crossed the edge, as a percentage of the pill, so the fill grows from there.
  const mark = (e: React.PointerEvent<HTMLAnchorElement>) => {
    const el = ref.current;
    if (!el) return;
    const box = el.getBoundingClientRect();
    el.style.setProperty("--x", `${((e.clientX - box.left) / box.width) * 100}%`);
    el.style.setProperty("--y", `${((e.clientY - box.top) / box.height) * 100}%`);
  };

  // A gentle magnetic pull: the pill follows the pointer a little and its label a little more.
  const lean = (e: React.PointerEvent<HTMLAnchorElement>) => {
    const el = ref.current;
    if (!el || e.pointerType !== "mouse") return;
    const box = el.getBoundingClientRect();
    const dx = (e.clientX - (box.left + box.width / 2)) / box.width;
    const dy = (e.clientY - (box.top + box.height / 2)) / box.height;
    el.style.setProperty("--dx", dx.toFixed(3));
    el.style.setProperty("--dy", dy.toFixed(3));
  };

  const release = (e: React.PointerEvent<HTMLAnchorElement>) => {
    mark(e);
    ref.current?.style.setProperty("--dx", "0");
    ref.current?.style.setProperty("--dy", "0");
  };

  return (
    <div className={`${styles.option} ${styles[tone]}`}>
      <Link
        ref={ref}
        href={href}
        prefetch={prefetch}
        className={styles.pill}
        aria-describedby={noteId}
        onPointerEnter={mark}
        onPointerMove={lean}
        onPointerLeave={release}
      >
        <span className={styles.fill} aria-hidden="true" />
        <span className={styles.roll}>
          <span className={styles.face}>{label}</span>
          <span className={styles.face} aria-hidden="true">
            {label}
          </span>
        </span>
      </Link>
      <p id={noteId} className={styles.note}>
        {note}
      </p>
    </div>
  );
}
