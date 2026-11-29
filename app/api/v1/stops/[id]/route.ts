import { NextResponse } from "next/server";
import {
  getStopById,
  updateStop,
  deleteStop,
  toApiStop,
  validateStopFields,
  parseStopId,
  getLinesUsingStop,
} from "@/lib/stops";
import { isAuthorized } from "@/lib/auth";
import {
  readJson,
  unauthorizedResponse,
  ValidationError,
  validationErrorResponse,
} from "@/lib/validation";

type Params = { params: Promise<{ id: string }> };

const invalidId = () => NextResponse.json({ error: "Invalid stop ID" }, { status: 400 });
const notFound = () => NextResponse.json({ error: "Stop not found" }, { status: 404 });

export async function GET(_request: Request, { params }: Params) {
  const id = parseStopId((await params).id);
  if (id === null) return invalidId();

  const stop = getStopById(id);
  return stop ? NextResponse.json(toApiStop(stop)) : notFound();
}

// Úprava mění jen údaje zastávky, ne její id -- zastávka proto zůstává
// na všech trasách a v jízdních řádech, kde byla.
export async function PUT(request: Request, { params }: Params) {
  if (!isAuthorized(request)) return unauthorizedResponse();

  const id = parseStopId((await params).id);
  if (id === null) return invalidId();

  try {
    const input = validateStopFields(await readJson(request));
    const stop = updateStop(id, input);
    return stop ? NextResponse.json(toApiStop(stop)) : notFound();
  } catch (error) {
    if (error instanceof ValidationError) return validationErrorResponse(error.details);
    throw error;
  }
}

export async function DELETE(request: Request, { params }: Params) {
  if (!isAuthorized(request)) return unauthorizedResponse();

  const id = parseStopId((await params).id);
  if (id === null) return invalidId();
  if (!getStopById(id)) return notFound();

  // Zastávku, která leží na některé trase, nesmažeme -- rozbili bychom
  // trasy i jízdní řády. Správce se dozví, na kterých linkách je.
  const lines = getLinesUsingStop(id);
  if (lines.length > 0) {
    const list = lines.map((line) => line.number).join(", ");
    return NextResponse.json(
      {
        error: `Stop is used on routes of lines: ${list}. Remove it from those routes first.`,
        lines,
      },
      { status: 409 }
    );
  }

  deleteStop(id);
  return new NextResponse(null, { status: 204 });
}
