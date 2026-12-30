"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";

type Stop = { id: number; name: string; x: number; y: number; is_transfer: boolean };
type Route = { id: number; direction: "outbound" | "inbound"; stop_ids: number[] };
type Line = { id: number; number: string; name: string; color: string; routes: Route[] };
type MapData = {
  stops: Stop[];
  stops_without_coordinates: { id: number; name: string }[];
  lines: Line[];
};
type Point = { id: number; x: number; y: number };
type Segment = { key: string; line: Line; routeId: number; from: Point; to: Point };

type State = { status: "loading" } | { status: "error" } | { status: "ok"; data: MapData };
const SIZE = 1000;
const MARGIN = 70;
const LANE_GAP = 12;

export default function NetworkMap() {
  const [state, setState] = useState<State>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    fetch("/api/v1/map", { cache: "no-store" })
      .then((response) => {
        if (!response.ok) throw new Error("Map request failed");
        return response.json() as Promise<MapData>;
      })
      .then((data) => {
        if (!cancelled) setState({ status: "ok", data });
      })
      .catch(() => {
        if (!cancelled) setState({ status: "error" });
      });
    return () => { cancelled = true; };
  }, []);

  const data = state.status === "ok" ? state.data : null;
  const layout = useMemo(() => {
    if (!data) return null;

    const minX = data.stops.length ? Math.min(...data.stops.map((stop) => stop.x)) : 0;
    const maxX = data.stops.length ? Math.max(...data.stops.map((stop) => stop.x)) : 1;
    const minY = data.stops.length ? Math.min(...data.stops.map((stop) => stop.y)) : 0;
    const maxY = data.stops.length ? Math.max(...data.stops.map((stop) => stop.y)) : 1;
    const spanX = maxX - minX || 1;
    const spanY = maxY - minY || 1;
    const scale = Math.min((SIZE - MARGIN * 2) / spanX, (SIZE - MARGIN * 2) / spanY);
    const drawnWidth = spanX * scale;
    const drawnHeight = spanY * scale;
    const xOffset = (SIZE - drawnWidth) / 2;
    const yOffset = (SIZE - drawnHeight) / 2;
    const points = new Map<number, Point>(data.stops.map((stop) => [stop.id, {
      id: stop.id,
      x: xOffset + (stop.x - minX) * scale,
      y: SIZE - yOffset - (stop.y - minY) * scale,
    }]));

    const segments: Segment[] = [];
    for (const line of data.lines) {
      for (const route of line.routes) {
        // Neznámé souřadnice přeskočíme, ale zachováme spojení mezi
        // nejbližšími zastávkami, které souřadnice mají.
        const routePoints = route.stop_ids
          .map((id) => points.get(id))
          .filter((point): point is Point => point !== undefined);
        for (let index = 1; index < routePoints.length; index += 1) {
          const from = routePoints[index - 1];
          const to = routePoints[index];
          segments.push({
            key: from.id < to.id ? `${from.id}:${to.id}` : `${to.id}:${from.id}`,
            line,
            routeId: route.id,
            from,
            to,
          });
        }
      }
    }

    const groups = new Map<string, Segment[]>();
    for (const segment of segments) {
      const group = groups.get(segment.key) ?? [];
      if (!group.some((item) => item.line.id === segment.line.id)) group.push(segment);
      groups.set(segment.key, group);
    }

    return { points, segments, groups };
  }, [data]);

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      <h1 className="text-2xl font-semibold text-brand-blue-dark sm:text-3xl">Mapa linek</h1>
      <p className="mt-2 text-brand-black/70">Schéma zastávek a linek v areálu.</p>

      {state.status === "loading" && <p className="mt-8">Načítám mapu…</p>}
      {state.status === "error" && (
        <p className="mt-8 text-brand-black/70">Mapu se nepodařilo načíst. Zkuste to prosím znovu.</p>
      )}
      {data && layout && (
        <>
          {data.stops.length > 0 ? (
            <div className="mt-6 overflow-hidden rounded-2xl border border-brand-blue/15 bg-white shadow-sm">
              <svg
                viewBox={`0 0 ${SIZE} ${SIZE}`}
                role="img"
                aria-labelledby="map-title map-description"
                className="block h-auto max-h-[75vh] w-full"
                preserveAspectRatio="xMidYMid meet"
              >
                <title id="map-title">Mapa linek a zastávek</title>
                <desc id="map-description">Kliknutím na bod otevřete detail zastávky.</desc>
                {layout.segments.map((segment, index) => {
                  const group = layout.groups.get(segment.key) ?? [segment];
                  const laneIndex = group.findIndex((item) => item.line.id === segment.line.id);
                  const from = segment.from.id < segment.to.id ? segment.from : segment.to;
                  const to = segment.from.id < segment.to.id ? segment.to : segment.from;
                  const dx = to.x - from.x;
                  const dy = to.y - from.y;
                  const length = Math.hypot(dx, dy) || 1;
                  const centeredLane = laneIndex - (group.length - 1) / 2;
                  const offset = centeredLane * LANE_GAP;
                  const offsetX = (-dy / length) * offset;
                  const offsetY = (dx / length) * offset;
                  return (
                    <line
                      key={`${segment.line.id}-${segment.routeId}-${segment.key}-${index}`}
                      x1={segment.from.x + offsetX}
                      y1={segment.from.y + offsetY}
                      x2={segment.to.x + offsetX}
                      y2={segment.to.y + offsetY}
                      stroke={segment.line.color}
                      strokeWidth="7"
                      strokeLinecap="round"
                      opacity="0.92"
                    >
                      <title>Linka {segment.line.number}: {segment.line.name}</title>
                    </line>
                  );
                })}
                {data.stops.map((stop) => {
                  const point = layout.points.get(stop.id);
                  if (!point) return null;
                  return (
                    <a key={stop.id} href={`/stops/${stop.id}`} aria-label={`Zastávka ${stop.name} – otevřít detail`}>
                      <title>{stop.name} – otevřít detail zastávky</title>
                      {stop.is_transfer && (
                        <circle cx={point.x} cy={point.y} r="16" fill="white" stroke="#1a1a1a" strokeWidth="3" />
                      )}
                      <circle
                        cx={point.x}
                        cy={point.y}
                        r={stop.is_transfer ? 9 : 7}
                        fill={stop.is_transfer ? "#0070bb" : "white"}
                        stroke="#1a1a1a"
                        strokeWidth="3"
                      />
                      <text
                        x={point.x + 14}
                        y={point.y - 12}
                        fontSize="22"
                        fontWeight={stop.is_transfer ? 700 : 500}
                        fill="#1a1a1a"
                        stroke="white"
                        strokeWidth="6"
                        paintOrder="stroke"
                      >{stop.name}</text>
                    </a>
                  );
                })}
              </svg>
            </div>
          ) : (
            <p className="mt-8 text-brand-black/70">Žádné zastávky zatím nemají zadané souřadnice.</p>
          )}

          <div className="mt-6 flex flex-wrap gap-x-5 gap-y-2" aria-label="Legenda linek">
            {data.lines.map((line) => (
              <span key={line.id} className="inline-flex items-center gap-2 text-sm text-brand-black">
                <span className="h-1 w-6 rounded-full" style={{ backgroundColor: line.color }} aria-hidden />
                Linka {line.number} · {line.name}
              </span>
            ))}
          </div>

          <section className="mt-8" aria-labelledby="unmapped-stops-heading">
            <h2 id="unmapped-stops-heading" className="text-lg font-semibold text-brand-blue-dark">
              Zastávky mimo mapu
            </h2>
            {data.stops_without_coordinates.length === 0 ? (
              <p className="mt-2 text-sm text-brand-black/70">Všechny zastávky mají souřadnice.</p>
            ) : (
              <ul className="mt-3 flex flex-wrap gap-2">
                {data.stops_without_coordinates.map((stop) => (
                  <li key={stop.id}>
                    <Link href={`/stops/${stop.id}`} className="inline-flex rounded-full border border-brand-blue/20 px-3 py-1.5 text-sm text-brand-blue-dark hover:bg-brand-blue/5">
                      {stop.name}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}

