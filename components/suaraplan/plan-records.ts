import plan from "@/public/plan.json";

/** A checked map record from public/plan.json. Captions, pages and links come from here, never from model output. */
export type PlanFigure = (typeof plan.figures)[number];
export type Language = "en" | "ms";

export const PLAN_REVISION = "mbpj-rkk-2025-09";
export const OFFICIAL_ORIGIN = "https://www.mbpj.gov.my/";

export const planDocument = {
  revision: PLAN_REVISION,
  title: plan.document_title,
  pages: plan.page_count,
  pdf: plan.source_pdf_url,
};
export const figures = plan.figures;
export const themes = plan.themes as Record<string, { en: string; ms: string }>;
export const sections = ["Seksyen 19", "Seksyen 51", "Seksyen 51A"];

export function isOfficialUrl(url: unknown): url is string {
  if (typeof url !== "string" || !url.startsWith(OFFICIAL_ORIGIN)) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && parsed.origin === "https://www.mbpj.gov.my";
  } catch {
    return false;
  }
}

export function resolveFigure(id: unknown, revision: string = PLAN_REVISION): PlanFigure | null {
  if (revision !== PLAN_REVISION || typeof id !== "string" || !id) return null;
  const found = plan.figures.find((item) => item.id === id);
  if (!found || !isOfficialUrl(found.page_link)) return null;
  return found;
}

export function figure(id: string): PlanFigure {
  const found = resolveFigure(id);
  if (!found) throw new Error(`No checked record for ${id}`);
  return found;
}

export const imageUrl = (path: string) => `/${path.replace(/^\/+/, "")}`;
