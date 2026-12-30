import { NextResponse } from "next/server";
import { isAuthorized } from "@/lib/auth";
import { getLineFrequency } from "@/lib/stats";
import { getLineById } from "@/lib/lines";
import { parseStopId } from "@/lib/stops";
import { unauthorizedResponse } from "@/lib/validation";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isAuthorized(request)) return unauthorizedResponse();
  const id = parseStopId((await params).id);
  if (id === null) return NextResponse.json({ error: "Invalid line ID" }, { status: 400 });
  if (!getLineById(id)) return NextResponse.json({ error: "Line not found" }, { status: 404 });
  return NextResponse.json(getLineFrequency(id));
}
