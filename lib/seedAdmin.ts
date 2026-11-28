import type Database from "better-sqlite3";
import { hashPassword } from "@/lib/password";

// Výchozí účet správce, který musí vzniknout v každé nové instanci
// aplikace (zadání úkolu „Účet správce“).
const ADMIN_USERNAME = "admin";
const ADMIN_PASSWORD = "Th1nk_D1ff3r3nt_Ac4d3my";

// Vytvoří účet správce, pokud ještě neexistuje. Opakované spuštění
// nic nezmění -- kontrola i vložení běží v jedné IMMEDIATE transakci
// (viz seedStops.ts) a username je navíc v databázi UNIQUE.
// Pokud správce heslo mezitím změní, seed ho zpátky nepřepíše.
export function seedAdmin(db: Database.Database) {
  const seed = db.transaction(() => {
    const exists = db
      .prepare("SELECT 1 FROM users WHERE username = ?")
      .get(ADMIN_USERNAME);
    if (exists) return;

    db.prepare("INSERT INTO users (username, password_hash) VALUES (?, ?)").run(
      ADMIN_USERNAME,
      hashPassword(ADMIN_PASSWORD)
    );
  });

  seed.immediate();
}
