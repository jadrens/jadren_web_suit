import SchulteGridClient from "./SchulteGridClient";
import { createPageMetadata } from "@lib/seo";

export const metadata = createPageMetadata({
  title: "Schulte Grid & Trail Making",
  description: "Train visual search speed, peripheral vision, and sustained attention with Schulte Grid and alternating 1-A-2-B trail making.",
  path: "/tools/cognitive-training/schulte-grid",
  keywords: ["schulte grid", "schulte table", "trail making", "visual attention", "舒尔特方格", "专注力训练"],
});

export default function SchulteGridPage() {
  return <SchulteGridClient />;
}
