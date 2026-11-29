import { NextResponse } from "next/server";

// Společné pomůcky pro validaci vstupu správy (trasy, spoje).
//
// Chybová odpověď 400 má tvar { error, details: [{ field, message }] },
// aby správce v administraci viděl, které pole je špatně.

export type FieldError = { field: string; message: string };

export class ValidationError extends Error {
  constructor(public details: FieldError[]) {
    super("Invalid request data");
  }
}

// Správa dat (fáze 5) vrací pro neplatný obsah 422 Unprocessable Content.
export function validationErrorResponse(details: FieldError[], status = 422) {
  return NextResponse.json(
    { error: "Invalid request data", details },
    { status }
  );
}

export const unauthorizedResponse = () =>
  NextResponse.json({ error: "Unauthorized" }, { status: 401 });

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isPositiveInt(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1;
}

// Načte JSON tělo požadavku; při nevalidním JSON vrátí undefined.
export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return undefined;
  }
}
