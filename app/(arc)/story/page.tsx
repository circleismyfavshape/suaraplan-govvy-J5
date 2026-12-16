import type { Metadata } from "next";
import { PlanStory } from "@/components/suaraplan/plan-story";

export const metadata: Metadata = { title: "How SuaraPlan reads the plan | SuaraPlan by Govvy" };

export default function StoryPage() {
  return <PlanStory />;
}
