import { createHash, randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import { DUMMY_PASSWORD_HASH, verifyPassword } from "@/lib/password";

// Přihlášení správce přes neprůhledný (opaque) token.
//
// Token je 32 náhodných bajtů -- nic se z něj nedá vyčíst ani podvrhnout.
// V databázi je uložený jen jeho SHA-256 hash s koncem platnosti, takže
// token jde při odhlášení okamžitě zneplatnit (u JWT by to bez další
// tabulky nešlo). Platnost je omezená na TOKEN_TTL_SECONDS.

export const TOKEN_TTL_SECONDS = 60 * 60; // 1 hodina

export type User = { id: number; username: string };

const hashToken = (token: string) =>
  createHash("sha256").update(token).digest("hex");

// Ověří jméno a heslo. Vrátí uživatele, nebo null -- volající se
// nedozví, jestli bylo špatně jméno, nebo heslo.
export function checkCredentials(username: string, password: string): User | null {
  const row = db
    .prepare("SELECT id, username, password_hash FROM users WHERE username = ?")
    .get(username) as (User & { password_hash: string }) | undefined;

  // I pro neexistujícího uživatele spočítáme hash, aby odpověď trvala
  // stejně dlouho a podle času nešlo poznat, že jméno neexistuje.
  const ok = verifyPassword(password, row?.password_hash ?? DUMMY_PASSWORD_HASH);
  if (!row || !ok) return null;

  return { id: row.id, username: row.username };
}

export function createSession(userId: number): { token: string; expiresIn: number } {
  const token = randomBytes(32).toString("base64url");
  const now = Date.now();

  // Při přihlášení zároveň uklidíme prošlá přihlášení.
  db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(now);
  db.prepare(
    "INSERT INTO sessions (user_id, token_hash, created_at, expires_at) VALUES (?, ?, ?, ?)"
  ).run(userId, hashToken(token), now, now + TOKEN_TTL_SECONDS * 1000);

  return { token, expiresIn: TOKEN_TTL_SECONDS };
}

// Token z hlavičky "Authorization: Bearer <token>", nebo null.
export function getBearerToken(request: Request): string | null {
  const header = request.headers.get("authorization");
  if (!header) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  return match ? match[1] : null;
}

// Přihlášený uživatel podle tokenu v požadavku, nebo null
// (token chybí, je neplatný, prošlý nebo už odhlášený).
export function getUserFromRequest(request: Request): User | null {
  const token = getBearerToken(request);
  if (!token) return null;

  const row = db
    .prepare(
      `SELECT u.id AS id, u.username AS username
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ?`
    )
    .get(hashToken(token), Date.now()) as User | undefined;

  return row ?? null;
}

// Odhlášení: token okamžitě přestane platit.
export function deleteSession(token: string) {
  db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hashToken(token));
}
