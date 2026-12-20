"use client";

import Image from "next/image";
import { useState } from "react";
import type { ProcessStage } from "@/content/types";
import styles from "./fun.module.css";

export function ProcessDeck({ stages, initial = 0 }: { stages: ProcessStage[]; initial?: number }) {
  const [stageIndex, setStageIndex] = useState(initial);
  const [photoIndex, setPhotoIndex] = useState(0);
  const stage = stages[stageIndex];
  const photo = stage.images[photoIndex];

  function showStage(index: number) {
    setStageIndex(index);
    setPhotoIndex(0);
  }

  return (
    <div className={styles.deck}>
      <div className={styles.stageList} role="group" aria-label="Build stages">
        {stages.map(({ label }, index) => (
          <button
            key={label}
            type="button"
            aria-pressed={stageIndex === index}
            aria-controls="build-stage"
            onClick={() => showStage(index)}
          >
            <span className={styles.stageNumber} aria-hidden>
              {String(index + 1).padStart(2, "0")}
            </span>
            <span className={styles.stageLabel}>{label}</span>
          </button>
        ))}
      </div>
      <div className={styles.stagePanel} id="build-stage" data-portrait={photo.height > photo.width}>
        <div className={styles.photoControls}>
          <h3>{stage.label}</h3>
          {stage.images.length > 1 && (
            <div className={styles.thumbs} role="group" aria-label={`${stage.label} photos`}>
              {stage.images.map((image, index) => (
                <button
                  key={image.src}
                  type="button"
                  aria-label={`Photo ${index + 1}: ${image.alt}`}
                  aria-pressed={photoIndex === index}
                  onClick={() => setPhotoIndex(index)}
                >
                  <Image src={image.src} alt="" fill sizes="53px" />
                </button>
              ))}
            </div>
          )}
        </div>
        <figure className={styles.stageFigure}>
          <div className={styles.stageFrame}>
            <Image key={photo.src} src={photo.src} alt="" fill sizes="(max-width: 760px) 90vw, 57vw" />
          </div>
          <figcaption aria-live="polite">
            <span>{photo.alt}</span>
            <span>
              {photoIndex + 1} / {stage.images.length}
            </span>
          </figcaption>
        </figure>
        <div className={styles.stageNotes}>
          <p>{stage.when}</p>
          <p>{stage.caption}</p>
        </div>
      </div>
    </div>
  );
}
