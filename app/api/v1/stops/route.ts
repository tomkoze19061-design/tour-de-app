import { NextResponse } from "next/server";
import { getAllStops, createStop, toApiStop, validateStopFields } from "@/lib/stops";
import { isAuthorized } from "@/lib/auth";
import {
  readJson,
  unauthorizedResponse,
  ValidationError,
  validationErrorResponse,
} from "@/lib/validation";

export async function GET() {
  const stops = getAllStops();
  return NextResponse.json(stops.map(toApiStop));
}

export async function POST(request: Request) {
  // Autorizaci ověřujeme jako úplně první krok -- neautorizovaný
  // požadavek nesmí nijak ovlivnit stav databáze, i kdyby byla
  // data jinak platná.
  if (!isAuthorized(request)) return unauthorizedResponse();

  try {
    // Pole "id" generuje databáze -- pokud ho klient pošle, je to pole
    // mimo specifikaci a vstup se odmítne (422 se seznamem chyb).
    const input = validateStopFields(await readJson(request));
    return NextResponse.json(toApiStop(createStop(input)), { status: 201 });
  } catch (error) {
    if (error instanceof ValidationError) return validationErrorResponse(error.details);
    throw error;
  }
}
