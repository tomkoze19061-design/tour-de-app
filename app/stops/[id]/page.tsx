"use client";

import { Suspense, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Image from "next/image";
import type { ApiStop } from "@/lib/stops";
import type { Line } from "@/lib/lines";
import LineLinks from "@/components/LineLinks";
import StopDepartures from "@/components/StopDepartures";
import DateSwitcher from "@/components/DateSwitcher";
import { NoticeList } from "@/components/Notices";
import { noticesOnDate, toNoticeRef } from "@/lib/restrictions";
import { useServiceDate } from "@/lib/useServiceDate";

type State =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ok"; stop: ApiStop };

export default function StopDetailPage() {
  // useSearchParams (zvolený den) vyžaduje Suspense.
  return (
    <Suspense>
      <StopDetailPageContent />
    </Suspense>
  );
}

function StopDetailPageContent() {
  const params = useParams<{ id: string }>();
  const { date, suffix } = useServiceDate();
  const [state, setState] = useState<State>({ status: "loading" });
  // Linky na zastávce jsou doplňková informace -- když se nenačtou,
  // detail zastávky se zobrazí i tak.
  const [lines, setLines] = useState<Line[] | null>(null);

  useEffect(() => {
    let cancelled = false;

    fetch(`/api/v1/stops/${params.id}/lines`)
      .then((res) => (res.ok ? res.json() : []))
      .then((data: Line[]) => {
        if (!cancelled) setLines(data);
      })
      .catch(() => {
        if (!cancelled) setLines([]);
      });

    return () => {
      cancelled = true;
    };
  }, [params.id]);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const res = await fetch(`/api/v1/stops/${params.id}`);

        if (res.status === 404) {
          if (!cancelled) {
            setState({ status: "error", message: "Zastávka nebyla nalezena." });
          }
          return;
        }

        if (!res.ok) {
          if (!cancelled) {
            setState({
              status: "error",
              message: "Zastávku se nepodařilo načíst. Zkuste to prosím znovu.",
            });
          }
          return;
        }

        const stop = (await res.json()) as ApiStop;
        if (!cancelled) {
          setState({ status: "ok", stop });
        }
      } catch {
        if (!cancelled) {
          setState({
            status: "error",
            message: "Zastávku se nepodařilo načíst. Zkuste to prosím znovu.",
          });
        }
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [params.id]);

  if (state.status === "loading") {
    return (
      <div className="mx-auto max-w-3xl px-6 py-16">
        <p className="text-brand-black/70">Načítám zastávku…</p>
      </div>
    );
  }

  if (state.status === "error") {
    return (
      <div className="mx-auto max-w-3xl px-6 py-16">
        <h1 className="text-2xl font-semibold text-brand-blue-dark">
          Zastávka
        </h1>
        <p className="mt-4 text-brand-black/70">{state.message}</p>
      </div>
    );
  }

  const { stop } = state;

  const features: { label: string; active: boolean }[] = [
    { label: "Bezbariérový přístup", active: stop.wheelchair_accessible },
    { label: "Přístřešek", active: stop.has_shelter },
    { label: "Automat na jízdenky", active: stop.has_ticket_machine },
  ];

  return (
    <div className="mx-auto max-w-3xl px-6 py-16">
      <h1 className="text-2xl font-semibold text-brand-blue-dark">
        {stop.name}
      </h1>

      <DateSwitcher />
      <NoticeList
        notices={noticesOnDate(date).filter((n) => n.stopNames.includes(stop.name)).map(toNoticeRef)}
      />

      {stop.image_url && (
        <div className="relative mt-6 h-64 w-full overflow-hidden rounded-xl bg-brand-blue/5">
          <Image
            src={stop.image_url}
            alt={stop.name}
            fill
            className="object-cover"
            sizes="100vw"
          />
        </div>
      )}

      <ul className="mt-6 flex flex-wrap gap-2">
        {features.map((feature) => (
          <li
            key={feature.label}
            className={`inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-medium ${
              feature.active
                ? "bg-brand-green/30 text-brand-blue-dark"
                : "bg-brand-black/5 text-brand-black/50"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                feature.active ? "bg-brand-teal-2" : "bg-brand-black/30"
              }`}
              aria-hidden
            />
            {feature.label}: {feature.active ? "ano" : "ne"}
          </li>
        ))}
      </ul>

      <section className="mt-8">
        <h2 className="text-lg font-semibold text-brand-blue-dark">
          Linky na zastávce
        </h2>
        {lines === null ? (
          <p className="mt-2 text-sm text-brand-black/60">Načítám linky…</p>
        ) : lines.length === 0 ? (
          <p className="mt-2 text-sm text-brand-black/60">
            Tuto zastávku momentálně neobsluhuje žádná linka.
          </p>
        ) : (
          <div className="mt-3">
            <LineLinks lines={lines} size="md" />
          </div>
        )}
      </section>

      <StopDepartures key={date} stopId={params.id} date={date} suffix={suffix} />
    </div>
  );
}
