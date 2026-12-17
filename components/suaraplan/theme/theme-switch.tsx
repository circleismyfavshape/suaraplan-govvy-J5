"use client";

import { useId, useRef, type KeyboardEvent } from "react";
import { LayoutGroup, motion, useReducedMotion } from "motion/react";
import { Moon, Sun } from "lucide-react";
import { motionTokens } from "@/components/arc/motion-tokens";
import { useTheme, type Resolved } from "./theme";
import styles from "./theme-switch.module.css";

const OPTIONS: { value: Resolved; label: string; Icon: typeof Sun }[] = [
  { value: "light", label: "Light", Icon: Sun },
  { value: "dark", label: "Dark", Icon: Moon },
];

/**
 * Light or dark. Until the resident picks one, the site follows the device and the switch shows what the device uses;
 * a click saves the choice in this browser. A radio group: arrow keys move the choice, and only the chosen option is a tab stop.
 * `labelled` shows the words beside the icons, for menus and panels with room for them. `tone="on-dark"` suits a panel
 * that is dark in both themes, such as the join page's rail.
 */
export function ThemeSwitch({ labelled = false, tone, className }: { labelled?: boolean; tone?: "on-dark"; className?: string }) {
  const { resolved, setPreference } = useTheme();
  const reduced = useReducedMotion();
  const id = useId();
  const group = useRef<HTMLDivElement>(null);
  const index = OPTIONS.findIndex(option => option.value === resolved);

  function onKeyDown(event: KeyboardEvent) {
    const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = OPTIONS[(index + step + OPTIONS.length) % OPTIONS.length];
    setPreference(next.value);
    group.current?.querySelector<HTMLElement>(`[data-value="${next.value}"]`)?.focus();
  }

  return (
    <div ref={group} role="radiogroup" aria-label="Appearance" className={`${styles.root} ${className ?? ""}`} data-labelled={labelled || undefined} data-tone={tone} onKeyDown={onKeyDown}>
      <LayoutGroup id={id}>
        {OPTIONS.map(({ value, label, Icon }) => {
          const checked = value === resolved;
          return (
            <button key={value} type="button" role="radio" aria-checked={checked} tabIndex={checked ? 0 : -1} data-value={value}
              className={styles.option} title={labelled ? undefined : label} aria-label={labelled ? undefined : label} onClick={() => setPreference(value)}>
              {checked && <motion.span className={styles.selection} layoutId="theme-selection" aria-hidden="true"
                transition={reduced ? { duration: 0 } : motionTokens.spring.morph} />}
              <Icon size={15} strokeWidth={2} aria-hidden="true" />
              {labelled && <span>{label}</span>}
            </button>
          );
        })}
      </LayoutGroup>
    </div>
  );
}
