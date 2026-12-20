import Image from "next/image";
import Link from "next/link";
import { getProject } from "@/content/projects";
import { pageMeta } from "@/lib/site";
import { Flight } from "./Flight";
import { ProcessDeck } from "./ProcessDeck";
import styles from "./fun.module.css";

export const metadata = pageMeta({
  title: "The Workbench",
  path: "/fun",
  description:
    "Explore Henry Zhao’s wooden spoon in an interactive woodworking journal, from grid-paper drawings to the final coat of oil.",
});

export default function FunPortfolio() {
  const spoon = getProject("wooden-spoon")!;
  const { about, process, finished, favorite, challenging, impression } = spoon;
  const drawing = process!.stages[0].images[0];
  const board = getProject("cutting-board")!;

  return (
    <Flight>
      <main id="main" tabIndex={-1}>
        <section id="workbench" className={styles.hero} aria-labelledby="hero-heading" tabIndex={-1}>
          <div className={styles.heroCopy}>
            <h1 id="hero-heading" className={styles.heroTitle}>
              {about!.heading}
            </h1>
            <p className={styles.intro}>
              At the end of September this was a plain rectangular block sitting on my bench. Seven weeks later it was
              a spoon.
            </p>
          </div>
          <a className={styles.heroLink} href="#drawing">
            Scroll <span aria-hidden>↓</span>
          </a>
          <Link href={`/${spoon.slug}`} prefetch={false} className={styles.fullProject}>
            Full project
          </Link>
        </section>

        <section id="drawing" className={styles.drawing} aria-labelledby="drawing-heading" tabIndex={-1}>
          <div className={styles.chapterHeading}>
            <span>02</span>
            <span>The drawing</span>
          </div>
          <div className={styles.drawingLayout}>
            <figure className={styles.drawingPhoto}>
              <Image
                src={drawing.src}
                alt={drawing.alt}
                width={drawing.width}
                height={drawing.height}
                sizes="(max-width: 760px) 90vw, 55vw"
                loading="eager"
              />
              <figcaption>Top and side views on grid paper</figcaption>
            </figure>
            <div className={styles.drawingCopy}>
              <h2 id="drawing-heading">I drew the design on grid paper.</h2>
              <p>{about!.body[1]}</p>
              <a href="#process" className={styles.textLink}>
                Go to the build <span aria-hidden>↓</span>
              </a>
            </div>
          </div>
        </section>

        <section id="process" className={styles.process} aria-labelledby="process-heading" tabIndex={-1}>
          <div className={styles.chapterHeading}>
            <span>03</span>
            <span>The build</span>
          </div>
          <div className={styles.processHeading}>
            <h2 id="process-heading">{process!.heading}</h2>
            <p>{process!.intro}</p>
          </div>
          <ProcessDeck stages={process!.stages} />
        </section>

        <section id="finish" className={styles.finish} aria-labelledby="finish-heading" tabIndex={-1}>
          <div className={styles.chapterHeading}>
            <span>04</span>
            <span>The finish</span>
          </div>
          <div className={styles.finishLayout}>
            <div className={styles.finishCopy}>
              <h2 id="finish-heading">Then one coat went on.</h2>
              {favorite!.body.map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}
              <details className={styles.note}>
                <summary>
                  {challenging!.heading} <span aria-hidden>＋</span>
                </summary>
                {challenging!.body.map((paragraph) => (
                  <p key={paragraph}>{paragraph}</p>
                ))}
              </details>
              <details className={styles.note}>
                <summary>
                  {impression!.heading} <span aria-hidden>＋</span>
                </summary>
                {impression!.body.map((paragraph) => (
                  <p key={paragraph}>{paragraph}</p>
                ))}
              </details>
            </div>
            <div className={styles.grain}>
              {[favorite!.image, finished!.overall[1]].map((image) => (
                <Image
                  key={image.src}
                  src={image.src}
                  alt={image.alt}
                  width={image.width}
                  height={image.height}
                  sizes="(max-width: 760px) 45vw, 25vw"
                />
              ))}
            </div>
          </div>
          <div className={styles.finishedViews}>
            {finished!.details.map((photo) => (
              <figure key={photo.src}>
                <Image
                  src={photo.src}
                  alt={photo.alt}
                  width={photo.width}
                  height={photo.height}
                  sizes="(max-width: 520px) 87vw, 29vw"
                />
                <figcaption>{photo.caption}</figcaption>
              </figure>
            ))}
          </div>
        </section>

        <section id="projects" className={styles.projects} aria-labelledby="projects-heading" tabIndex={-1}>
          <div className={styles.chapterHeading}>
            <span>05</span>
            <span>Projects</span>
          </div>
          <div className={styles.projectHeading}>
            <h2 id="projects-heading">On the bench.</h2>
          </div>
          <div className={styles.projectLinks}>
            <Link href={`/${spoon.slug}`} prefetch={false}>
              <span>{spoon.title}</span>
              <span>Full project write-up</span>
            </Link>
            <Link href={`/${board.slug}`} prefetch={false}>
              <span>{board.title}</span>
              <span>{board.status === "placeholder" ? "Coming soon" : "Full project write-up"}</span>
            </Link>
          </div>
          <footer className={styles.footer}>
            <Link href="/" prefetch={false}>
              Choose a version
            </Link>
            <a href="#workbench">
              Back to top <span aria-hidden>↑</span>
            </a>
          </footer>
        </section>
      </main>
    </Flight>
  );
}
