import DigitSpanClient from "./DigitSpanClient";
import { createPageMetadata } from "@lib/seo";

export const metadata = createPageMetadata({
  title: "Digit Span & Sequencing",
  description: "Train working memory with randomized forward, backward, ascending, descending, and transformational digit-span drills.",
  path: "/tools/cognitive-training/digit-span",
  keywords: ["digit span", "working memory", "cognitive training", "数字广度", "认知训练", "记忆训练"],
});

export default function DigitSpanPage() {
  return <DigitSpanClient />;
}
