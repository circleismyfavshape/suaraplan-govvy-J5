"use client";

import { useSyncExternalStore } from "react";

/*
 * The resident's sign-up is a simulation for the demo. Nothing is sent anywhere: the MyKad number, address and photos
 * are checked in the browser and then dropped. Only what the app needs to greet the resident and show their section
 * stays in this browser's storage. The project's rule holds: nothing that identifies a resident is stored by SuaraPlan.
 */

export type Section = "Seksyen 19" | "Seksyen 51" | "Seksyen 51A";
export const SECTIONS: Section[] = ["Seksyen 19", "Seksyen 51", "Seksyen 51A"];

export type Profile = {
  firstName: string;
  section: Section;
  verifiedAt: number;
  /** Set once the resident has finished or skipped the practice run. */
  practiced?: boolean;
};

const KEY = "suaraplan.resident.v1";
const listeners = new Set<() => void>();
let cached: { raw: string | null; value: Profile | null } = { raw: null, value: null };

function read(): Profile | null {
  if (typeof window === "undefined") return null;
  let raw: string | null = null;
  try { raw = window.localStorage.getItem(KEY); } catch { return null; }
  if (raw === cached.raw) return cached.value;
  let value: Profile | null = null;
  try {
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed.firstName === "string" && SECTIONS.includes(parsed.section) && typeof parsed.verifiedAt === "number")
      value = { firstName: parsed.firstName.slice(0, 40), section: parsed.section, verifiedAt: parsed.verifiedAt, practiced: !!parsed.practiced };
  } catch { value = null; }
  cached = { raw, value };
  return value;
}

function write(value: Profile | null) {
  try {
    if (value) window.localStorage.setItem(KEY, JSON.stringify(value));
    else window.localStorage.removeItem(KEY);
  } catch { /* private mode: the profile lasts for this page only */ }
  listeners.forEach(fn => fn());
}

export const profileStore = {
  get: read,
  save: (value: Profile) => write(value),
  update: (patch: Partial<Profile>) => { const current = read(); if (current) write({ ...current, ...patch }); },
  signOut: () => write(null),
};

function subscribe(fn: () => void) {
  listeners.add(fn);
  const onStorage = (e: StorageEvent) => { if (e.key === KEY) fn(); };
  window.addEventListener("storage", onStorage);
  return () => { listeners.delete(fn); window.removeEventListener("storage", onStorage); };
}

/** The signed-in resident, `null` when signed out, or `undefined` before the browser has been read. */
export function useProfile(): Profile | null | undefined {
  return useSyncExternalStore(subscribe, read, () => undefined);
}

/* ------------------------------------------------------------------ MyKad */

/** A MyKad number is YYMMDD-PB-###G: date of birth, a place-of-birth code and four more digits. Returns a reason when it can't be one. */
export function checkMyKad(input: string, now = new Date()): { ok: true; born: Date } | { ok: false; reason: string } {
  const digits = input.replace(/\D/g, "");
  if (digits.length !== 12) return { ok: false, reason: "A MyKad number has 12 digits, like 900215-10-5432." };
  const yy = +digits.slice(0, 2), mm = +digits.slice(2, 4), dd = +digits.slice(4, 6);
  const century = 2000 + yy > now.getFullYear() ? 1900 : 2000;
  const born = new Date(century + yy, mm - 1, dd);
  if (mm < 1 || mm > 12 || born.getMonth() !== mm - 1 || born.getDate() !== dd)
    return { ok: false, reason: "The first 6 digits should be a date of birth (YYMMDD). Check the month and day." };
  if (born > now) return { ok: false, reason: "That date of birth is in the future." };
  const pb = +digits.slice(6, 8);
  if (pb === 0) return { ok: false, reason: "Digits 7 and 8 are a place-of-birth code and can't be 00." };
  return { ok: true, born };
}

/** 900215105432 -> 900215-10-5432, as the resident types. */
export function formatMyKad(input: string) {
  const d = input.replace(/\D/g, "").slice(0, 12);
  return [d.slice(0, 6), d.slice(6, 8), d.slice(8)].filter(Boolean).join("-");
}

/** A fictional resident for demos, so nobody needs to type real details. The MyKad number is made up and passes only the format check. */
export const SAMPLE_RESIDENT = {
  fullName: "Aisyah binti Rahman",
  phone: "012-345 6789",
  street: "12, Jalan 19/9",
  section: "Seksyen 19" as Section,
  postcode: "46300",
  mykad: "900215-10-5432",
};
