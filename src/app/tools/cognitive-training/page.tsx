import CognitiveTrainingClient from "./CognitiveTrainingClient";
import { createPageMetadata } from "@lib/seo";

export const metadata = createPageMetadata({
  title: "Cognitive Training",
  description: "Working-memory and attention training exercises, including randomized digit-span recall and sequencing.",
  path: "/tools/cognitive-training",
  keywords: ["cognitive training", "working memory", "digit span", "认知训练", "工作记忆", "数字广度"],
});

export default function CognitiveTrainingPage() {
  return <CognitiveTrainingClient />;
}
