import type { NoticeRef, Platform, StopMode } from "@/lib/restrictions";

// Upozornění s plným textem (nad jízdním řádem, u zastávky).
export function NoticeList({ notices }: { notices: NoticeRef[] }) {
  if (notices.length === 0) return null;
  return (
    <ul className="mt-4 space-y-2" aria-label="Dopravní omezení">
      {notices.map((n) => (
        <li key={n.code} className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm">
          <p className="font-semibold text-amber-900">⚠ {n.title}</p>
          <p className="mt-1 text-amber-900/90">{n.message}</p>
        </li>
      ))}
    </ul>
  );
}

const SHORT: Record<NoticeRef["code"], string> = {
  stop_closed: "zkrácená trasa",
  stop_not_served: "některá zastávka bez obsluhy",
  diversion: "objížďka",
  request_stop: "některá zastávka na znamení",
  limited_wheelchair_access: "♿ bez bezbariérovosti",
  temporary_platform: "dočasné nástupiště",
  night_closure: "noční výluka",
};

// Krátké štítky do seznamů spojů a odjezdů.
export function NoticeTags({ notices }: { notices: NoticeRef[] }) {
  return (
    <>
      {notices.map((n) => (
        <span key={n.code} title={n.message} className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">
          {SHORT[n.code]}
        </span>
      ))}
    </>
  );
}

// Výrazné označení stavu konkrétní zastávky v jízdním řádu.
export function StopStatus({ mode, platform }: { mode: StopMode; platform: Platform }) {
  return (
    <>
      {mode === "pass_through" && (
        <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-bold text-white">✕ nezastavuje</span>
      )}
      {mode === "request_stop" && (
        <span className="rounded-full bg-amber-400 px-2 py-0.5 text-xs font-bold text-brand-black">✋ na znamení</span>
      )}
      {platform && (
        <span className="rounded-full bg-purple-700 px-2 py-0.5 text-xs font-bold text-white">
          ⇄ dočasné nástupiště {platform === "temporary_west" ? "západ" : "východ"}
        </span>
      )}
    </>
  );
}
