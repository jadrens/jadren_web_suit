import StroopClient from "./StroopClient";
import { createPageMetadata } from "@lib/seo";

export const metadata = createPageMetadata({
  title: "Stroop Conflict & Switching",
  description: "Train inhibitory control and attention switching with Stroop color-word interference drills.",
  path: "/tools/cognitive-training/stroop",
  keywords: ["stroop test", "inhibitory control", "cognitive training", "斯特鲁普", "抑制控制", "认知训练"],
});

export default function StroopPage() {
  return <StroopClient />;
}
