import { NextResponse } from "next/server";
import { checkCredentials, createSession } from "@/lib/session";

// Přihlášení správce (docs/api/phase-5-auth.openapi.yaml).
// 200 + token | 400 špatný tvar požadavku | 401 špatné jméno nebo heslo.
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Username and password are required" },
      { status: 400 }
    );
  }

  const { username, password } = (body ?? {}) as Record<string, unknown>;
  if (
    typeof body !== "object" ||
    body === null ||
    Array.isArray(body) ||
    typeof username !== "string" ||
    typeof password !== "string" ||
    username.length === 0 ||
    password.length === 0
  ) {
    return NextResponse.json(
      { error: "Username and password are required" },
      { status: 400 }
    );
  }

  const user = checkCredentials(username, password);
  if (!user) {
    // Stejná odpověď pro špatné jméno i špatné heslo.
    return NextResponse.json(
      { error: "Invalid username or password" },
      { status: 401 }
    );
  }

  const { token, expiresIn } = createSession(user.id);
  return NextResponse.json({
    token,
    token_type: "Bearer",
    expires_in: expiresIn,
  });
}
