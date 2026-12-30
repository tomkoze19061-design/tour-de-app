"use client";

import { usePathname, useRouter } from "next/navigation";
import { useServiceDate } from "@/lib/useServiceDate";

export default function DateSwitcher() {
  const router = useRouter();
  const pathname = usePathname();
  const { date, today } = useServiceDate();
  const go = (value: string) =>
    router.replace(value && value !== today ? `${pathname}?date=${value}` : pathname, { scroll: false });

  return (
    <div className="mt-6 flex flex-wrap items-center gap-3 text-sm">
      <label className="flex items-center gap-2 font-medium text-brand-blue-dark">
        Jízdní řád pro den
        <input
          type="date"
          value={date}
          onChange={(e) => go(e.target.value)}
          className="rounded-lg border border-brand-blue/30 px-3 py-1.5 text-brand-black"
        />
      </label>
      {date !== today && (
        <button type="button" onClick={() => go(today)} className="font-medium text-brand-blue hover:underline">
          Zpět na dnešek
        </button>
      )}
    </div>
  );
}
