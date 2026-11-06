"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { countPageview } from "./goatcounter";

// count.js runs with no_onload, so this counts the first load and every
// client-side navigation. count.js itself skips iframes (the /embed routes
// framed by the personal site) and localhost.
export default function GoatCounterPageviewTracker() {
  const pathname = usePathname();
  const lastCountedRef = useRef<string | null>(null);

  useEffect(() => {
    if (!pathname || lastCountedRef.current === pathname) {
      return;
    }
    lastCountedRef.current = pathname;
    countPageview(pathname);
  }, [pathname]);

  return null;
}
