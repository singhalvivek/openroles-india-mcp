"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import styles from "./SiteHeader.module.css";

const LINKS = [
  { href: "/", label: "Search" },
  { href: "/connect", label: "Add to your AI" },
  { href: "/how-it-works", label: "How it works" },
  { href: "/status", label: "Status" },
];

export function NavLinks() {
  const path = usePathname();
  return (
    <nav aria-label="Main" className={styles.nav}>
      <ul>
        {LINKS.map((l) => {
          const here = l.href === "/" ? path === "/" : path.startsWith(l.href);
          return (
            <li key={l.href}>
              <Link href={l.href} aria-current={here ? "page" : undefined}>
                {l.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
