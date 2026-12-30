"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { adminFetch } from "@/lib/adminSession";

type Overview = { stops: number; lines: number; routes: number; trips: number };
type Line = { id: number; number: string; name: string };
type Ranking = { stop: { id: number; name: string }; departures: number };
type Issue = {
  type: string;
  entity: { kind: "stop" | "line" | "route"; id: number; name: string };
  message: string;
  gap_from?: string;
  gap_to?: string;
};
type Frequency = { line_id: number; outbound: number[]; inbound: number[] };

export default function AdminStats() {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [lineId, setLineId] = useState("");
  const [frequency, setFrequency] = useState<Frequency | null>(null);
  const [ranking, setRanking] = useState<Ranking[]>([]);
  const [issues, setIssues] = useState<Issue[]>([]);
  const [maxGap, setMaxGap] = useState("30");
  const [error, setError] = useState<string | null>(null);


  const load = useCallback(async () => {
    try {
      const [overviewRes, linesRes, rankingRes, issuesRes] = await Promise.all([
        adminFetch("/api/v1/stats/overview"),
        adminFetch("/api/v1/lines"),
        adminFetch("/api/v1/stats/stops?limit=10"),
        adminFetch(`/api/v1/stats/issues?max_gap=${encodeURIComponent(maxGap)}`),
      ]);
      if (![overviewRes, linesRes, rankingRes, issuesRes].every((res) => res.ok)) throw new Error("Statistiky se nepodařilo načíst.");
      const [overviewData, linesData, rankingData, issuesData] = await Promise.all([
        overviewRes.json() as Promise<Overview>, linesRes.json() as Promise<Line[]>,
        rankingRes.json() as Promise<Ranking[]>, issuesRes.json() as Promise<Issue[]>,
      ]);
      setOverview(overviewData);
      setLines(linesData);
      setRanking(rankingData);
      setIssues(issuesData);
      setLineId((current) => current && linesData.some((line) => String(line.id) === current) ? current : String(linesData[0]?.id ?? ""));
      setError(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Statistiky se nepodařilo načíst.");
    }
  }, [maxGap]);

  useEffect(() => {
    const firstLoad = setTimeout(() => { void load(); }, 0);
    const timer = setInterval(() => { void load(); }, 15000);
    const refreshWhenVisible = () => { if (document.visibilityState === "visible") void load(); };
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => { clearTimeout(firstLoad); clearInterval(timer); document.removeEventListener("visibilitychange", refreshWhenVisible); };
  }, [load]);

  useEffect(() => {
    if (!lineId) return;
    let cancelled = false;
    const fetchFrequency = () => adminFetch(`/api/v1/stats/lines/${lineId}/frequency`)
      .then(async (res) => { if (!res.ok) throw new Error(); return await res.json() as Frequency; })
      .then((data) => { if (!cancelled) setFrequency(data); })
      .catch(() => { if (!cancelled) setFrequency(null); });
    void fetchFrequency();
    const timer = setInterval(() => { void fetchFrequency(); }, 15000);
    const refreshWhenVisible = () => { if (document.visibilityState === "visible") void fetchFrequency(); };
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => { cancelled = true; clearInterval(timer); document.removeEventListener("visibilitychange", refreshWhenVisible); };
  }, [lineId]);

  const card = "rounded-xl border border-brand-blue/15 bg-white p-4";
  const maxCount = Math.max(1, ...(frequency ? [...frequency.outbound, ...frequency.inbound] : [1]));
  const entityHref = (issue: Issue) => issue.entity.kind === "stop"
    ? `/admin/stops?edit=${issue.entity.id}`
    : issue.entity.kind === "line"
      ? `/admin/lines?edit=${issue.entity.id}`
      : `/admin/lines?route=${issue.entity.id}`;

  return (
    <div className="mx-auto max-w-5xl px-6 py-10">
      <h1 className="text-2xl font-semibold text-brand-blue-dark">Administrace</h1>
      <p className="mt-2 text-brand-black/70">Přehled sítě a jejího provozu. Data se obnovují automaticky každých 15 sekund.</p>
      {error && <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">{error}</p>}

      <section className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="Souhrn sítě">
        {([ ["Zastávky", overview?.stops], ["Linky", overview?.lines], ["Trasy", overview?.routes], ["Spoje", overview?.trips] ] as const).map(([label, count]) => (
          <div className={card} key={label}><p className="text-sm text-brand-black/60">{label}</p><p className="mt-1 text-2xl font-semibold text-brand-blue-dark">{count ?? "…"}</p></div>
        ))}
      </section>

      <section className={`${card} mt-6`}>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div><h2 className="text-lg font-semibold text-brand-blue-dark">Spoje podle hodin</h2><p className="text-sm text-brand-black/60">Odjezdy z první zastávky, zvlášť pro každý směr.</p></div>
          <label className="text-sm font-medium">Linka
            <select value={lineId} onChange={(event) => setLineId(event.target.value)} className="ml-2 rounded-lg border border-brand-blue/20 px-3 py-2">
              {lines.map((line) => <option key={line.id} value={line.id}>{line.number} – {line.name}</option>)}
            </select>
          </label>
        </div>
        {frequency ? (
          <div className="mt-5 overflow-x-auto pb-2">
            <div className="grid min-w-[700px] grid-cols-24 gap-1" role="img" aria-label="Sloupcový graf spojů podle hodin">
              {Array.from({ length: 24 }, (_, hour) => {
                const outbound = frequency.outbound[hour]; const inbound = frequency.inbound[hour];
                return <div key={hour} className="flex h-40 flex-col items-center justify-end gap-1" title={`${hour}:00 – tam ${outbound}, zpět ${inbound}`}>
                  <span className="text-[10px] text-brand-black/60">{outbound + inbound || ""}</span>
                  <div className="flex h-28 w-full items-end justify-center gap-0.5">
                    <span className="w-2/5 rounded-t bg-brand-blue" style={{ height: `${Math.max(2, outbound / maxCount * 100)}%` }} />
                    <span className="w-2/5 rounded-t bg-brand-green" style={{ height: `${Math.max(2, inbound / maxCount * 100)}%` }} />
                  </div>
                  <span className="text-[10px] text-brand-black/60">{String(hour).padStart(2, "0")}</span>
                </div>;
              })}
            </div>
            <p className="mt-3 text-xs text-brand-black/60"><span className="text-brand-blue">■</span> Tam <span className="ml-3 text-green-600">■</span> Zpět</p>
          </div>
        ) : <p className="mt-4 text-sm text-brand-black/60">Pro vybranou linku nejsou data k zobrazení.</p>}
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section className={card}>
          <h2 className="text-lg font-semibold text-brand-blue-dark">Nejvytíženější zastávky</h2>
          {ranking.length ? <ol className="mt-3 space-y-2">{ranking.map((item, index) => <li key={item.stop.id} className="flex items-center gap-3 text-sm">
            <span className="w-5 text-right text-brand-black/50">{index + 1}.</span><Link href={`/admin/stops?edit=${item.stop.id}`} className="flex-1 text-brand-blue-dark hover:underline">{item.stop.name}</Link><span className="tabular-nums">{item.departures} odjezdů</span>
          </li>)}</ol> : <p className="mt-3 text-sm text-brand-black/60">Zatím žádná data.</p>}
        </section>

        <section className={card}>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div><h2 className="text-lg font-semibold text-brand-blue-dark">Problémy v datech</h2><p className="text-sm text-brand-black/60">Mezeru v taktu hlásíme nad zvolenou hranici.</p></div>
            <label className="text-sm">Max. mezera (min)
              <input type="number" min="1" max="1440" value={maxGap} onChange={(event) => setMaxGap(event.target.value)} className="ml-2 w-20 rounded-lg border border-brand-blue/20 px-2 py-1.5" />
            </label>
          </div>
          {issues.length ? <ul className="mt-4 space-y-2">{issues.map((issue, index) => <li key={`${issue.type}-${issue.entity.id}-${index}`} className="rounded-lg bg-brand-blue/5 p-3 text-sm">
            <p>{issue.message}</p><Link href={entityHref(issue)} className="mt-1 inline-block text-xs font-medium text-brand-blue hover:underline">Upravit {issue.entity.kind === "stop" ? "zastávku" : issue.entity.kind === "line" ? "linku" : "trasu"} {issue.entity.name} →</Link>
          </li>)}</ul> : <p className="mt-4 text-sm text-brand-black/60">Nebyly nalezeny žádné problémy.</p>}
        </section>
      </div>
    </div>
  );
}


