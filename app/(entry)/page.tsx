import { normalHome } from "@/lib/site";
import { Pill } from "./Pill";
import styles from "./chooser.module.css";

/**
 * The front door: pick a version before anything heavy loads. Fun is the 3D flight (it loads behind
 * its own red fire), Normal the photo-by-photo write-up (behind the gold one).
 */
export default function Chooser() {
  return (
    <main id="main" tabIndex={-1} className={styles.chooser}>
      <header className={styles.title}>
        <h1>Maker Portfolio</h1>
        <p>Henry Zhao, Woodworking, Fall 2026</p>
      </header>
      <nav className={styles.versions} aria-label="Portfolio versions">
        <Pill href="/fun" label="Fun" note="Fly through the build in 3D." tone="fun" />
        <Pill href={normalHome} prefetch={false} label="Normal" note="The full write‑up, photo by photo." tone="normal" />
      </nav>
    </main>
  );
}
