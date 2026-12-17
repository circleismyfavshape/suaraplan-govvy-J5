"use client";

import { useId, useRef, type KeyboardEvent } from "react";
import { LayoutGroup, motion, useReducedMotion } from "motion/react";
import { Monitor, Moon, Sun } from "lucide-react";
import { motionTokens } from "@/components/arc/motion-tokens";
import { useTheme, type Preference } from "./theme";
import styles from "./theme-switch.module.css";

const OPTIONS: { value: Preference; label: string; Icon: typeof Sun }[] = [
  { value: "light", label: "Light", Icon: Sun },
  { value: "dark", label: "Dark", Icon: Moon },
  { value: "system", label: "System", Icon: Monitor },
];

/**
 * Light, dark or follow the device. A radio group: arrow keys move the choice, and only the chosen option is a tab stop.
 * `labelled` shows the words beside the icons, for menus and panels with room for them. `tone="on-dark"` suits a panel
 * that is dark in both themes, such as the join page's rail.
 */
export function ThemeSwitch({ labelled = false, tone, className }: { labelled?: boolean; tone?: "on-dark"; className?: string }) {
  const { preference, setPreference } = useTheme();
  const reduced = useReducedMotion();
  const id = useId();
  const group = useRef<HTMLDivElement>(null);
  const index = OPTIONS.findIndex(option => option.value === preference);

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
          const checked = value === preference;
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
