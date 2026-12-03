import StunDetectClient from "./StunDetectClient";
import { createPageMetadata } from "@lib/seo";

export const metadata = createPageMetadata({
  title: "STUN Detect",
  description: "Query multiple public STUN servers over WebRTC from your browser and see which public IP addresses and locations they report.",
  path: "/tools/stun-detect",
  keywords: ["STUN test", "WebRTC IP leak", "WebRTC leak test", "NAT public IP", "STUN server checker"],
});

export default function StunDetectPage() {
  return <StunDetectClient />;
}
