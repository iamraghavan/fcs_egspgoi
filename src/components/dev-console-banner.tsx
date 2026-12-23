"use client";

import { useEffect, useRef } from "react";

export function DevConsoleBanner() {
  const printed = useRef(false);

  useEffect(() => {
    if (printed.current) return;
    printed.current = true;

    console.info(
      "%c CreditWise %c Faculty Credit System\nDeveloped by Dev. Raghavan for E.G.S. Pillay Group of Institutions.\nNeed help? Visit the Help page or contact your institution administrator.\nSecurity reminder: Never paste unknown code here or share account tokens.",
      "background:#17324d;color:#fff;font-weight:700;padding:4px 8px;border-radius:4px",
      "color:inherit;font-weight:400;line-height:1.6",
    );
  }, []);

  return null;
}
