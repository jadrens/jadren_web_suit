import NBackClient from "./NBackClient";
import { createPageMetadata } from "@lib/seo";

export const metadata = createPageMetadata({
  title: "Dual / Single N-Back",
  description: "Train working memory updating with dual position-and-letter N-Back drills and adaptive difficulty.",
  path: "/tools/cognitive-training/n-back",
  keywords: ["n-back", "dual n-back", "working memory", "cognitive training", "认知训练", "工作记忆"],
});

export default function NBackPage() {
  return <NBackClient />;
}
