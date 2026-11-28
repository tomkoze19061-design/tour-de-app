import { NextResponse } from "next/server";
import { isAuthorized } from "@/lib/auth";
import { parseStopId } from "@/lib/stops";
import { deleteRoute, getRoute, updateRoute, validateRouteInput } from "@/lib/routes";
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

  try {
    const input = validateRouteInput(await readJson(request));
    const route = updateRoute(id, input);
    return route ? NextResponse.json(route) : notFound();
  } catch (error) {
    if (error instanceof ValidationError) return validationErrorResponse(error.details);
    throw error;
  }
}

export async function DELETE(request: Request, { params }: Params) {
  if (!isAuthorized(request)) return unauthorizedResponse();

  const id = parseStopId((await params).id);
  if (id === null) return invalidId();

  return deleteRoute(id) ? new NextResponse(null, { status: 204 }) : notFound();
}
