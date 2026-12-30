import { NextResponse } from "next/server";
import { isAuthorized } from "@/lib/auth";
import { getTripDetail } from "@/lib/timetables";
import { createTrip, validateTripInput } from "@/lib/trips";
import {
  readJson,
  unauthorizedResponse,
  ValidationError,
  validationErrorResponse,
} from "@/lib/validation";

// POST /api/v1/trips -- nový spoj { route_id, stops: [...] } s jízdním řádem.
export async function POST(request: Request) {
  if (!isAuthorized(request)) return unauthorizedResponse();

  try {
    const trip = validateTripInput(await readJson(request));
    const id = createTrip(trip);
    return NextResponse.json(getTripDetail(id, null), { status: 201 });
  } catch (error) {
    // Spoje vrací pro neplatná data 400 (viz zadání Správa spojů).
    if (error instanceof ValidationError) return validationErrorResponse(error.details, 400);
    throw error;
  }
}
