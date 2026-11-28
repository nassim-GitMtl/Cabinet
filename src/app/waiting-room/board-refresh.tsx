"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Keeps the kiosk board current without storing queue data on the device. */
export function BoardRefresh() {
  const router = useRouter();
  useEffect(() => {
    const timer = window.setInterval(() => router.refresh(), 10_000);
    return () => window.clearInterval(timer);
  }, [router]);
  return null;
}
