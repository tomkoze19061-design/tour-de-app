"use client";

import { useSearchParams } from "next/navigation";
import { isValidServiceDate, todayInCampus } from "@/lib/time";

// Den, pro který se zobrazuje jízdní řád: z adresy (?date=), jinak dnešek.
export function useServiceDate() {
  const value = useSearchParams().get("date");
  const today = todayInCampus();
  const date = value && isValidServiceDate(value) ? value : today;
  // Přípona odkazů, aby zvolený den zůstal i na další stránce.
  const suffix = date === today ? "" : `?date=${date}`;
  return { date, today, suffix };
}
