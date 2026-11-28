import { NextResponse } from "next/server";
import { deleteSession, getBearerToken, getUserFromRequest } from "@/lib/session";

// Odhlášení: token okamžitě přestane platit.
// Není ve Swagger kontraktu -- je to doplněk pro administraci, aby
// odhlášení nebylo jen smazání tokenu v prohlížeči.
export async function POST(request: Request) {
  const token = getBearerToken(request);
  if (!token || !getUserFromRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  deleteSession(token);
  return new NextResponse(null, { status: 204 });
}
