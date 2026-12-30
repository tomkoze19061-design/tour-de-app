import { NextResponse } from "next/server";
import { getMapData } from "@/lib/map";

export function GET() {
  return NextResponse.json(getMapData());
}
