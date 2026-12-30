import { NextResponse } from "next/server";
import { isAuthorized } from "@/lib/auth";
import { parseStopId } from "@/lib/stops";
import { getTripDetail } from "@/lib/timetables";
import { isValidServiceDate, todayInCampus } from "@/lib/time";
import { deleteTrip, tripExists, updateTrip, validateTripInput } from "@/lib/trips";
import {
  readJson,
  unauthorizedResponse,
  ValidationError,
  validationErrorResponse,
} from "@/lib/validation";

type Params = { params: Promise<{ id: string }> };

const invalidId = () => NextResponse.json({ error: "Invalid trip ID" }, { status: 400 });
const notFound = () => NextResponse.json({ error: "Trip not found" }, { status: 404 });

// Detail spoje: linka, směr a jízdní řád v pořadí trasy.
// Volitelný parametr ?service_date=YYYY-MM-DD (viz lines/[id]/trips).
export async function GET(request: Request, { params }: Params) {
  const id = parseStopId((await params).id);
  if (id === null) return invalidId();

  const query = new URL(request.url).searchParams;
  const serviceDate = query.get("service_date");
  if (!isValidServiceDate(serviceDate)) {
    return NextResponse.json({ error: "Invalid service_date" }, { status: 400 });
  }

  const base = query.get("view") === "base" && isAuthorized(request);
  const trip = getTripDetail(id, base ? null : serviceDate ?? todayInCampus());
  return trip ? NextResponse.json(trip) : notFound();
}

// Nahradí trasu i celý jízdní řád spoje.
export async function PUT(request: Request, { params }: Params) {
  if (!isAuthorized(request)) return unauthorizedResponse();

  const id = parseStopId((await params).id);
  if (id === null) return invalidId();
  // Neexistující spoj je 404 bez ohledu na tělo požadavku.
  if (!tripExists(id)) return notFound();

  try {
    const trip = validateTripInput(await readJson(request));
    if (!updateTrip(id, trip)) return notFound();
    return NextResponse.json(getTripDetail(id, null));
  } catch (error) {
    // Spoje vrací pro neplatná data 400 (viz zadání Správa spojů).
    if (error instanceof ValidationError) return validationErrorResponse(error.details, 400);
    throw error;
  }
}

export async function DELETE(request: Request, { params }: Params) {
  if (!isAuthorized(request)) return unauthorizedResponse();

  const id = parseStopId((await params).id);
  if (id === null) return invalidId();

  return deleteTrip(id) ? new NextResponse(null, { status: 204 }) : notFound();
}
