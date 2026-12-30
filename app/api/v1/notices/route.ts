import { NextResponse } from "next/server";
import { getAllLines } from "@/lib/lines";
import { noticesOnDate } from "@/lib/restrictions";
import { getAllStops } from "@/lib/stops";
import { isValidServiceDate, todayInCampus } from "@/lib/time";

export const dynamic = "force-dynamic";

// Omezení platná v daný den, včetně dotčených linek a zastávek.
export async function GET(request: Request) {
  const serviceDate = new URL(request.url).searchParams.get("service_date");
  if (!isValidServiceDate(serviceDate)) {
    return NextResponse.json({ error: "Invalid service_date" }, { status: 400 });
  }

  const lines = getAllLines();
  const stops = getAllStops().map(({ id, name, image_url }) => ({ id, name, image_url }));

  return NextResponse.json(
    noticesOnDate(serviceDate ?? todayInCampus()).map(({ lineNumbers, stopNames, ...notice }) => ({
      ...notice,
      lines: lines.filter((l) => lineNumbers.includes(l.number)),
      stops: stops.filter((s) => stopNames.includes(s.name)),
    }))
  );
}
