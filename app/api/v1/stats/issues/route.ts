import { NextResponse } from "next/server";
import { isAuthorized } from "@/lib/auth";
import { getStatsIssues } from "@/lib/stats";
import { unauthorizedResponse, validationErrorResponse } from "@/lib/validation";

export function GET(request: Request) {
  if (!isAuthorized(request)) return unauthorizedResponse();
  const raw = new URL(request.url).searchParams.get("max_gap");
  const maxGap = raw === null ? 30 : (/^[0-9]+$/.test(raw) ? Number(raw) : NaN);
  if (!Number.isInteger(maxGap) || maxGap < 1 || maxGap > 1440) {
    return validationErrorResponse([{ field: "max_gap", message: "Must be an integer from 1 to 1440" }], 400);
  }
  return NextResponse.json(getStatsIssues(maxGap));
}
