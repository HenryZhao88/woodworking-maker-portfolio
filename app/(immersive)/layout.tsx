import type { ReactNode } from "react";
import { EmberField } from "@/components/embers/EmberField";
import { FunLoader } from "@/components/embers/FunLoader";
import styles from "./entry.module.css";

export default function ImmersiveLayout({ children }: { children: ReactNode }) {
  return (
    <div className={styles.world}>
      <FunLoader />
      <EmberField>{children}</EmberField>
    </div>
  );
}
