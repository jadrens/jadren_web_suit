import SpatialSpanClient from "./SpatialSpanClient";
import { createPageMetadata } from "@lib/seo";

export const metadata = createPageMetadata({
  title: "Corsi Spatial Span",
  description: "Train visuospatial working memory by reproducing sequences of highlighted blocks in forward, backward, or randomly revealed order.",
  path: "/tools/cognitive-training/spatial-span",
  keywords: ["corsi block", "spatial span", "working memory", "cognitive training", "空间记忆", "认知训练"],
});

export default function SpatialSpanPage() {
  return <SpatialSpanClient />;
}
