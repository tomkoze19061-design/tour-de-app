// Dopravní omezení (bonus "Dopravní novinky", fáze 6).
//
// Jízdní řád v databázi zůstává beze změny. Omezení se na něj "přiloží"
// až při čtení, podle zvoleného dne (service_date). Mimo platnost omezení
// tak jízdní řád vypadá přesně jako ve fázi 4.
//
// Soubor neimportuje databázi, takže ho používá i frontend.

export type NoticeCode =
  | "stop_closed"
  | "stop_not_served"
  | "diversion"
  | "request_stop"
  | "limited_wheelchair_access"
  | "temporary_platform"
  | "night_closure";

export type NoticeRef = { code: NoticeCode; title: string; message: string };

export type NoticeDefinition = NoticeRef & {
  id: number;
  valid_from: string;
  valid_to: string | null; // null = do odvolání
  lineNumbers: string[];
  stopNames: string[];
};

export type StopMode = "regular" | "request_stop" | "pass_through";
export type Platform = "temporary_west" | "temporary_east" | null;

export const TEMPORARY_LINE = "X";

const C_STOPS = ["Edison East", "Notebook Quay", "Kernel Hub", "Library Loop", "Byte Square", "Quantum Commons"];

export const NOTICES: NoticeDefinition[] = [
  {
    id: 1,
    code: "stop_closed",
    title: "Uzavření konečné Turing Terminal",
    message:
      "Turing Terminal je zcela uzavřen. Spoje linky A začínají a končí v Ada Exchange. Náhradní doprava není, z Ada Exchange vede pěší trasa.",
    valid_from: "2026-09-19T04:30:00+02:00",
    valid_to: null,
    lineNumbers: ["A"],
    stopNames: ["Turing Terminal", "Ada Exchange"],
  },
  {
    id: 2,
    code: "stop_not_served",
    title: "Pixel Park bez obsluhy",
    message:
      "Spoje linky A zastávkou Pixel Park jen projíždějí. Použijte Ada Exchange nebo Byte Square. Obnovení se předpokládá na jaře 2027 (termín není potvrzen).",
    valid_from: "2026-10-12T00:00:00+02:00",
    valid_to: null,
    lineNumbers: ["A"],
    stopNames: ["Pixel Park"],
  },
  {
    id: 3,
    code: "diversion",
    title: "Jednosměrný provoz linky B",
    message:
      "Linka B směr Hopper Hall jede z Kernel Hub přes Library Loop do Ada Exchange a vynechává Compiler Court. Směr Campus Gate se nemění.",
    valid_from: "2026-10-19T04:30:00+02:00",
    valid_to: "2026-11-15T23:59:00+01:00",
    lineNumbers: ["B"],
    stopNames: ["Compiler Court", "Library Loop", "Kernel Hub", "Ada Exchange"],
  },
  {
    id: 4,
    code: "request_stop",
    title: "Zvláštní režim Lambda Lane",
    message:
      "Od 20:00 je Lambda Lane ve směru Campus Gate na znamení. Výstup oznamte řidiči už v Syntax Square, nastupuje se předními dveřmi. Panel na nástupišti směr Campus Gate je nepřetržitě mimo provoz.",
    valid_from: "2026-09-22T20:00:00+02:00",
    valid_to: null,
    lineNumbers: ["B"],
    stopNames: ["Lambda Lane"],
  },
  {
    id: 5,
    code: "limited_wheelchair_access",
    title: "Omezení bezbariérovosti linky C",
    message:
      "Spoje linky C nejsou bezbariérové. Výjimkou jsou spoje z Edison East v 6:42 a 14:18 v pracovní dny. Zastávky bezbariérové zůstávají.",
    valid_from: "2026-10-05T04:30:00+02:00",
    valid_to: null,
    lineNumbers: ["C"],
    stopNames: C_STOPS,
  },
  {
    id: 6,
    code: "temporary_platform",
    title: "Dvě polohy zastávky Library Loop",
    message:
      "Ve směru Quantum Commons zastavuje linka C na dočasném nástupišti: do 15:59 západ (asi 140 m před zastávkou), od 16:00 východ (asi 90 m za zastávkou).",
    valid_from: "2026-11-02T04:30:00+01:00",
    valid_to: "2026-12-18T23:59:00+01:00",
    lineNumbers: ["C"],
    stopNames: ["Library Loop"],
  },
  {
    id: 7,
    code: "night_closure",
    title: "Noční rozdělení sítě u Kernel Hub",
    message:
      "V nocích Po/Út až Čt/Pá od 22:30 do 4:30 (kromě 16./17. 11.) linka B nejede přes Kernel Hub, linka C tam nezastavuje a jezdí náhradní linka X.",
    valid_from: "2026-11-09T22:30:00+01:00",
    valid_to: "2026-12-04T04:30:00+01:00",
    lineNumbers: ["B", "C", "X"],
    stopNames: ["Ada Exchange", "Library Loop", "Kernel Hub", "Syntax Square", "Compiler Court"],
  },
];

// Omezení, jejichž platnost zasahuje do daného dne (YYYY-MM-DD).
export function noticesOnDate(date: string): NoticeDefinition[] {
  return NOTICES.filter(
    (n) => n.valid_from.slice(0, 10) <= date && (n.valid_to === null || date <= n.valid_to.slice(0, 10))
  );
}

export const toNoticeRef = ({ code, title, message }: NoticeRef): NoticeRef => ({ code, title, message });

const ref = (code: NoticeCode) => toNoticeRef(NOTICES.find((n) => n.code === code)!);

// --- Pomůcky pro datum a čas (minuty od začátku dne odjezdu spoje) ---

const NIGHT_START = 22 * 60 + 30;
const NIGHT_END = 4 * 60 + 30;

const weekday = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay(); // 0 = neděle

function previousDay(date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

// Začíná večer daného dne výluková noc?
function isClosureNight(date: string): boolean {
  const day = weekday(date);
  return date >= "2026-11-09" && date <= "2026-12-03" && day >= 1 && day <= 4 && date !== "2026-11-16";
}

// Patří spoj s tímto prvním odjezdem do výlukové noci?
function departsInClosureNight(date: string, start: number): boolean {
  if (start >= NIGHT_START) return isClosureNight(date);
  if (start < NIGHT_END) return isClosureNight(previousDay(date));
  return false;
}

// --- Uplatnění omezení na jeden spoj ---

export type BaseStop = {
  id: number;
  name: string;
  image_url: string | null;
  arrival: number;
  departure: number;
};

export type AdjustedStop = BaseStop & { mode: StopMode; platform: Platform; notices: NoticeRef[] };

export type AdjustedTrip = {
  stops: AdjustedStop[];
  wheelchairAccessible: boolean;
  // Omezení týkající se celého spoje (bez omezení jednotlivých zastávek).
  notices: NoticeRef[];
};

export type BaseTrip = {
  lineNumber: string;
  direction: "outbound" | "inbound";
  wheelchairAccessible: boolean;
  stops: BaseStop[]; // v pořadí trasy
};

const plain = (stop: BaseStop): AdjustedStop => ({ ...stop, mode: "regular", platform: null, notices: [] });

// Jízdní řád beze změn (pro správu spojů).
export function unrestricted(trip: BaseTrip): AdjustedTrip {
  return { stops: trip.stops.map(plain), wheelchairAccessible: trip.wheelchairAccessible, notices: [] };
}

// Vrátí podobu spoje v daný den, nebo null, když spoj ten den nejede.
export function applyRestrictions(
  trip: BaseTrip,
  date: string,
  findStop: (name: string) => { id: number; name: string; image_url: string | null } | undefined
): AdjustedTrip | null {
  const { lineNumber: line, direction } = trip;
  const first = trip.stops[0];
  const night = departsInClosureNight(date, first.departure);
  const notices: NoticeRef[] = [];
  let stops = trip.stops.map(plain);
  let wheelchairAccessible = trip.wheelchairAccessible;

  // 07: dočasná linka X jezdí jen o výlukových nocích
  if (line === TEMPORARY_LINE) {
    if (!night) return null;
    notices.push(ref("night_closure"));
  }

  // 01: uzavřený Turing Terminal
  if (line === "A" && date >= "2026-09-19") {
    const open = stops.filter((s) => s.name !== "Turing Terminal");
    if (open.length !== stops.length) {
      stops = open;
      notices.push(ref("stop_closed"));
    }
  }

  // 07: linka B je rozdělená, má přednost před jednosměrným provozem (03)
  if (line === "B" && night) {
    stops = stops.filter((s) => s.name !== "Kernel Hub" && s.name !== "Compiler Court");
    notices.push(ref("night_closure"));
  } else if (line === "B" && direction === "inbound" && date >= "2026-10-19" && date <= "2026-11-15") {
    // 03: místo Compiler Court přes Library Loop. Zadání časy pro Library
    // Loop neuvádí, proto přebírá časy vynechaného Compiler Court.
    const library = findStop("Library Loop");
    if (library && stops.some((s) => s.name === "Compiler Court")) {
      stops = stops.map((s) =>
        s.name === "Compiler Court" ? { ...s, id: library.id, name: library.name, image_url: library.image_url } : s
      );
      notices.push(ref("diversion"));
    }
  }

  if (stops.length < 2) return null;

  // 07: linka C projíždí Kernel Hub
  if (line === "C" && night) {
    stops = stops.map((s) => (s.name === "Kernel Hub" ? { ...s, mode: "pass_through" } : s));
    notices.push(ref("night_closure"));
  }

  // 05: bezbariérovost linky C
  if (line === "C" && date >= "2026-10-05") {
    const workday = weekday(date) >= 1 && weekday(date) <= 5;
    const guaranteed =
      workday && first.name === "Edison East" && (first.departure === 6 * 60 + 42 || first.departure === 14 * 60 + 18);
    if (!guaranteed) {
      wheelchairAccessible = false;
      notices.push(ref("limited_wheelchair_access"));
    }
  }

  stops = stops.map((stop) => {
    // 02: Pixel Park se projíždí
    if (line === "A" && stop.name === "Pixel Park" && date >= "2026-10-12") {
      return { ...stop, mode: "pass_through", notices: [ref("stop_not_served")] };
    }
    // 04: Lambda Lane na znamení od 20:00
    if (
      line === "B" && direction === "outbound" && stop.name === "Lambda Lane" &&
      date >= "2026-09-22" && stop.departure >= 20 * 60
    ) {
      return { ...stop, mode: "request_stop", notices: [ref("request_stop")] };
    }
    // 06: dočasné nástupiště Library Loop
    if (
      line === "C" && direction === "outbound" && stop.name === "Library Loop" &&
      date >= "2026-11-02" && date <= "2026-12-18"
    ) {
      return {
        ...stop,
        platform: stop.departure < 16 * 60 ? "temporary_west" : "temporary_east",
        notices: [ref("temporary_platform")],
      };
    }
    return stop;
  });

  return { stops, wheelchairAccessible, notices };
}

// Všechna upozornění spoje včetně těch ze zastávek, bez opakování.
export function allNotices(trip: AdjustedTrip): NoticeRef[] {
  const byCode = new Map<NoticeCode, NoticeRef>();
  for (const n of [...trip.notices, ...trip.stops.flatMap((s) => s.notices)]) byCode.set(n.code, n);
  return [...byCode.values()];
}
