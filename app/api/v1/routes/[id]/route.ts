import { NextResponse } from "next/server";
import { isAuthorized } from "@/lib/auth";
import { parseStopId } from "@/lib/stops";
import {
  deleteRoute,
  getRoute,
  routeExists,
  routeHasTrips,
  routeStopIds,
  updateRoute,
  validateRouteInput,
} from "@/lib/routes";
import {
  readJson,
  unauthorizedResponse,
  ValidationError,
  validationErrorResponse,
} from "@/lib/validation";

type Params = { params: Promise<{ id: string }> };

const invalidId = () => NextResponse.json({ error: "Invalid route ID" }, { status: 400 });
const notFound = () => NextResponse.json({ error: "Route not found" }, { status: 404 });

export async function GET(_request: Request, { params }: Params) {
  const id = parseStopId((await params).id);
  if (id === null) return invalidId();

  const route = getRoute(id);
  return route ? NextResponse.json(route) : notFound();
}

export async function PUT(request: Request, { params }: Params) {
  if (!isAuthorized(request)) return unauthorizedResponse();

  const id = parseStopId((await params).id);
  if (id === null) return invalidId();
  // Neexistující trasa je 404 bez ohledu na tělo požadavku.
  if (!routeExists(id)) return notFound();

  try {
    const input = validateRouteInput(await readJson(request));

    // Když po trase jezdí spoje, smí se změnit linka a směr, ale ne
    // zastávky ani jejich pořadí -- jízdní řády by přestaly sedět.
    const current = routeStopIds(id);
    const sameStops =
      current.length === input.stop_ids.length &&
      current.every((stopId, index) => stopId === input.stop_ids[index]);
    if (!sameStops && routeHasTrips(id)) {
      return NextResponse.json(
        { error: "Route has trips, its stops cannot change" },
        { status: 409 }
      );
    }

    const route = updateRoute(id, input);
    return route ? NextResponse.json(route) : notFound();
  } catch (error) {
    if (error instanceof ValidationError) return validationErrorResponse(error.details, 400);
    throw error;
  }
}

export async function DELETE(request: Request, { params }: Params) {
  if (!isAuthorized(request)) return unauthorizedResponse();

  const id = parseStopId((await params).id);
  if (id === null) return invalidId();
  if (!routeExists(id)) return notFound();

  if (routeHasTrips(id)) {
    return NextResponse.json(
      { error: "Route has trips, delete them first" },
      { status: 409 }
    );
  }

  deleteRoute(id);
  return new NextResponse(null, { status: 204 });
}
