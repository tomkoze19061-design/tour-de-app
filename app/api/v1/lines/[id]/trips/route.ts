import { NextResponse } from "next/server";
import { getLineById } from "@/lib/lines";
import { parseStopId } from "@/lib/stops";
import { getLineTrips } from "@/lib/timetables";
import { isValidServiceDate, todayInCampus } from "@/lib/time";
import { isAuthorized } from "@/lib/auth";

type Params = { params: Promise<{ id: string }> };

// Spoje linky jedoucí v daný den, chronologicky podle odjezdu z výchozí
// zastávky. Parametr ?service_date=YYYY-MM-DD, bez něj platí dnešek.
// ?view=base vrátí přihlášenému správci jízdní řád bez omezení.
export async function GET(request: Request, { params }: Params) {
  const id = parseStopId((await params).id);
  if (id === null) {
    return NextResponse.json({ error: "Invalid line ID" }, { status: 400 });
  }

  const query = new URL(request.url).searchParams;
  const serviceDate = query.get("service_date");
  if (!isValidServiceDate(serviceDate)) {
    return NextResponse.json({ error: "Invalid service_date" }, { status: 400 });
  }

  if (!getLineById(id)) {
    return NextResponse.json({ error: "Line not found" }, { status: 404 });
  }

  const base = query.get("view") === "base" && isAuthorized(request);
  return NextResponse.json(getLineTrips(id, base ? null : serviceDate ?? todayInCampus()));
}
