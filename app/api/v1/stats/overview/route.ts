import { NextResponse } from "next/server";
import { isAuthorized } from "@/lib/auth";
import { getStatsOverview } from "@/lib/stats";
import { unauthorizedResponse } from "@/lib/validation";

export function GET(request: Request) {
  if (!isAuthorized(request)) return unauthorizedResponse();
  return NextResponse.json(getStatsOverview());
}
