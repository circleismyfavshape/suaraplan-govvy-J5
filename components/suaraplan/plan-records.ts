import plan from "@/public/plan.json";

/** A checked map record from public/plan.json. Captions, pages and links come from here, never from model output. */
export type PlanFigure = (typeof plan.figures)[number];
export type Language = "en" | "ms";

export const planDocument = { title: plan.document_title, pages: plan.page_count, pdf: plan.source_pdf_url };
export const figures = plan.figures;
export const themes = plan.themes as Record<string, { en: string; ms: string }>;
export const sections = ["Seksyen 19", "Seksyen 51", "Seksyen 51A"];

export function figure(id: string): PlanFigure {
  const found = plan.figures.find(item => item.id === id);
  if (!found) throw new Error(`No checked record for ${id}`);
  return found;
}

export const imageUrl = (path: string) => `/${path}`;
