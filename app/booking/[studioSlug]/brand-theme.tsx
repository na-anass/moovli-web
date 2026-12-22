"use client";

// Applies the studio brand colour to the whole booking flow. The page content
// gets it from the wrapper's inline style (no flash on load); the booking sheet
// and popovers render in a portal under <body>, so the same variables are also
// set on <html> while the page is open, and removed when leaving it.

import { useEffect, type CSSProperties, type ReactNode } from "react";

export function BrandTheme({ vars, children }: { vars: Record<string, string> | null; children: ReactNode }) {
  useEffect(() => {
    if (!vars) return;
    const root = document.documentElement.style;
    const previous = Object.keys(vars).map((k) => [k, root.getPropertyValue(k)] as const);
    for (const [k, v] of Object.entries(vars)) root.setProperty(k, v);
    return () => {
      for (const [k, v] of previous) {
        if (v) root.setProperty(k, v);
        else root.removeProperty(k);
      }
    };
  }, [vars]);

  return <div style={(vars ?? undefined) as CSSProperties | undefined}>{children}</div>;
}
