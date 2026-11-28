import { NextResponse } from "next/server";
import { getUserFromRequest } from "@/lib/session";

// Přihlášený uživatel podle tokenu. Nikdy nevrací heslo ani jeho hash.
export async function GET(request: Request) {
  const user = getUserFromRequest(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return NextResponse.json({ id: user.id, username: user.username });
}
