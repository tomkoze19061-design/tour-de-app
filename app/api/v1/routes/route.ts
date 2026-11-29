import { NextResponse } from "next/server";
import { isAuthorized } from "@/lib/auth";
import { createRoute, validateRouteInput } from "@/lib/routes";
import {
  readJson,
  unauthorizedResponse,
  ValidationError,
  validationErrorResponse,
} from "@/lib/validation";

// POST /api/v1/routes -- nová trasa linky { line_id, direction, stop_ids }.
export async function POST(request: Request) {
  // Autorizace jako úplně první krok -- bez platného tokenu se nic nezmění.
  if (!isAuthorized(request)) return unauthorizedResponse();

  try {
    const input = validateRouteInput(await readJson(request));
    return NextResponse.json(createRoute(input), { status: 201 });
  } catch (error) {
    // Trasy vrací pro neplatná data 400 (viz Swagger fáze 5).
    if (error instanceof ValidationError) return validationErrorResponse(error.details, 400);
    throw error;
  }
}
