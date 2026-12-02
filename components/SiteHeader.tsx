import Link from "next/link";
import { NavLinks } from "./NavLinks.tsx";
import styles from "./SiteHeader.module.css";

export function SiteHeader() {
  return (
    <header className={styles.header}>
      <div className={`wrap ${styles.bar}`}>
        <Link href="/" className={styles.brand}>
          <span className={styles.tiles} aria-hidden="true">
            <span>O</span>
            <span>R</span>
          </span>
          <span className={styles.name}>
            OpenRoles <span className={styles.country}>India</span>
          </span>
        </Link>
        <NavLinks />
      </div>
    </header>
  );
}
