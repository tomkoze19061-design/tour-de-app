import { NextResponse } from "next/server";
import {
  getLineById,
  getLineDetail,
  updateLine,
  deleteLine,
  lineHasRoutes,
  validateLineFields,
} from "@/lib/lines";
import { parseStopId } from "@/lib/stops";
import { isAuthorized } from "@/lib/auth";
import {
  readJson,
  unauthorizedResponse,
  ValidationError,
  validationErrorResponse,
} from "@/lib/validation";

type Params = { params: Promise<{ id: string }> };

const badRequest = () =>
  NextResponse.json({ error: "Invalid line ID" }, { status: 400 });
const notFound = () =>
  NextResponse.json({ error: "Line not found" }, { status: 404 });

export async function GET(_request: Request, { params }: Params) {
  const id = parseStopId((await params).id);
  if (id === null) return badRequest();

  const line = getLineDetail(id);
  if (!line) return notFound();

  return NextResponse.json(line);
}

// Úprava mění jen údaje linky, její trasy zůstávají.
export async function PUT(request: Request, { params }: Params) {
  if (!isAuthorized(request)) return unauthorizedResponse();

  const id = parseStopId((await params).id);
  if (id === null) return badRequest();
  if (!getLineById(id)) return notFound();

  try {
    const line = updateLine(id, validateLineFields(await readJson(request)));
    return line ? NextResponse.json(line) : notFound();
  } catch (error) {
    if (error instanceof ValidationError) return validationErrorResponse(error.details, 400);
    throw error;
  }
}

export async function DELETE(request: Request, { params }: Params) {
  if (!isAuthorized(request)) return unauthorizedResponse();

  const id = parseStopId((await params).id);
  if (id === null) return badRequest();
  if (!getLineById(id)) return notFound();

  if (lineHasRoutes(id)) {
    return NextResponse.json(
      { error: "Line has routes, delete them first" },
      { status: 409 }
    );
  }

  deleteLine(id);
  return new NextResponse(null, { status: 204 });
}
