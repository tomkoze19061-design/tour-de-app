import { NextResponse } from "next/server";
import { isAuthorized } from "@/lib/auth";
import { getStopRanking } from "@/lib/stats";
import { unauthorizedResponse, validationErrorResponse } from "@/lib/validation";

export function GET(request: Request) {
  if (!isAuthorized(request)) return unauthorizedResponse();
  const raw = new URL(request.url).searchParams.get("limit");
  const limit = raw === null ? 10 : (/^[0-9]+$/.test(raw) ? Number(raw) : NaN);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    return validationErrorResponse([{ field: "limit", message: "Must be an integer from 1 to 100" }], 400);
  }
  return NextResponse.json(getStopRanking(limit));
}
