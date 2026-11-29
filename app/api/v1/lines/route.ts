import { NextResponse } from "next/server";
import { getAllLines, createLine, validateLineFields } from "@/lib/lines";
import { isAuthorized } from "@/lib/auth";
import {
  readJson,
  unauthorizedResponse,
  ValidationError,
  validationErrorResponse,
} from "@/lib/validation";

export async function GET() {
  return NextResponse.json(getAllLines());
}

export async function POST(request: Request) {
  // Autorizace se ověřuje jako první -- neautorizovaný požadavek
  // nesmí nijak ovlivnit stav databáze.
  if (!isAuthorized(request)) return unauthorizedResponse();

  try {
    const input = validateLineFields(await readJson(request));
    return NextResponse.json(createLine(input), { status: 201 });
  } catch (error) {
    // Linky a trasy vrací pro neplatná data 400 (viz Swagger fáze 5).
    if (error instanceof ValidationError) return validationErrorResponse(error.details, 400);
    throw error;
  }
}
