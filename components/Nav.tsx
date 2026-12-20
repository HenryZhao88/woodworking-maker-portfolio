"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { projects } from "@/content/projects";
import { normalHome } from "@/lib/site";
import styles from "./Nav.module.css";

const items = [
  { href: normalHome, label: "Home" },
  ...projects.map((p) => ({ href: `/${p.slug}`, label: p.navLabel })),
];

export function Nav() {
  const pathname = usePathname();
  return (
    <>
      <div className={styles.scrim} aria-hidden />
      <header className={styles.bar}>
        <Link
          href={normalHome}
          className={styles.logo}
          data-flip-id="site-title"
          aria-label="Maker Portfolio, home"
        >
          <span className={styles.logoMark} aria-hidden />
          <span>Maker Portfolio</span>
        </Link>
        <nav className={styles.nav} aria-label="Main">
          <ul>
            {items.map((item) => {
              const active =
                item.href === normalHome ? pathname === normalHome : pathname.startsWith(item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={styles.link}
                    data-nav-href={item.href}
                  >
                    <span
                      className={styles.label}
                      data-flip-id={`nav-${item.href}`}
                    >
                      {item.label}
                    </span>
                  </Link>
                </li>
              );
            })}
            <li>
              <Link href="/" className={styles.link}>Versions</Link>
            </li>
          </ul>
        </nav>
      </header>
    </>
  );
}
