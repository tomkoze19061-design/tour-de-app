import { NextResponse } from "next/server";
import { isAuthorized } from "@/lib/auth";
import { parseStopId } from "@/lib/stops";
import { routeExists } from "@/lib/routes";
import { generateTrips } from "@/lib/tripGenerator";
import { readJson, unauthorizedResponse, ValidationError, validationErrorResponse } from "@/lib/validation";

type Params = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Params) {
  if (!isAuthorized(request)) return unauthorizedResponse();

  const routeId = parseStopId((await params).id);
  if (routeId === null) return NextResponse.json({ error: "Invalid route ID" }, { status: 400 });
  if (!routeExists(routeId)) return NextResponse.json({ error: "Route not found" }, { status: 404 });

  const dryRunValue = new URL(request.url).searchParams.get("dry_run");
  if (dryRunValue !== null && dryRunValue !== "true" && dryRunValue !== "false") {
    return validationErrorResponse([{ field: "dry_run", message: "Must be true or false" }], 400);
  }

  try {
    const result = generateTrips(routeId, await readJson(request), dryRunValue === "true");
    return NextResponse.json(result, { status: dryRunValue === "true" ? 200 : 201 });
  } catch (error) {
    if (error instanceof ValidationError) return validationErrorResponse(error.details, 400);
    throw error;
  }
}
