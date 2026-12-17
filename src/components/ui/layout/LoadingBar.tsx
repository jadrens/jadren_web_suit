"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

export default function LoadingBar() {
  const pathname = usePathname();
  // The bar shows from a navigation until 300 ms later, when this catches up.
  const [settledPath, setSettledPath] = useState(pathname);
  const loading = settledPath !== pathname;

  useEffect(() => {
    const timer = setTimeout(() => setSettledPath(pathname), 300);
    return () => clearTimeout(timer);
  }, [pathname]);

  return (
    <div
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        height: 3,
        zIndex: 10000,
        opacity: loading ? 1 : 0,
        transition: "opacity 0.3s ease",
        pointerEvents: "none",
      }}
    >
      <div
        className="loading-bar-track"
        style={{
          height: "100%",
          background: "linear-gradient(90deg, transparent, var(--primary), transparent)",
          animation: loading ? "loading-bar 0.6s ease-in-out infinite" : "none",
        }}
      />
      <style>{`
        @keyframes loading-bar {
          0% { transform: translateX(-100%); }
          100% { transform: translateX(100%); }
        }
        @media (prefers-reduced-motion: reduce) {
          .loading-bar-track {
            animation: none !important;
          }
        }
      `}</style>
    </div>
  );
}
