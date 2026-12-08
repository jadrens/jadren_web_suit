import { createPageMetadata } from "@lib/seo";
import KnowledgePointsClient from "./KnowledgePointsClient";

export const metadata = createPageMetadata({
  title: "English Knowledge Points",
  description: "Record English knowledge points, organize your notes with AI, and quiz yourself from saved notes.",
  path: "/tools/english-learner/knowledge-points",
  keywords: ["English notes", "English practice", "AI quiz", "英语知识点"],
});

export default function KnowledgePointsPage() {
  return <KnowledgePointsClient />;
}
