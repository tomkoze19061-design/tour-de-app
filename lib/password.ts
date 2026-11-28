import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

// Hashování hesel algoritmem scrypt (je přímo v Node.js, bez další
// knihovny). Scrypt je navržený pro hesla: je záměrně pomalý a náročný
// na paměť, takže hádání hesel hrubou silou je drahé. Každé heslo má
// vlastní náhodnou sůl, takže dvě stejná hesla mají různý hash.
//
// Uložený formát: scrypt$N$r$p$<sůl base64>$<hash base64>
// Parametry ukládáme k hashi, aby šly později zvýšit a staré hashe
// pořád fungovaly.

const N = 16384; // cena (počet iterací), musí být mocnina 2
const R = 8; // velikost bloku
const P = 1; // paralelizace
const KEY_LENGTH = 64;
const SALT_LENGTH = 16;

export function hashPassword(password: string): string {
  const salt = randomBytes(SALT_LENGTH);
  const hash = scryptSync(password, salt, KEY_LENGTH, { N, r: R, p: P });
  return [
    "scrypt",
    N,
    R,
    P,
    salt.toString("base64"),
    hash.toString("base64"),
  ].join("$");
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;

  const [, n, r, p, saltB64, hashB64] = parts;
  const expected = Buffer.from(hashB64, "base64");
  const actual = scryptSync(password, Buffer.from(saltB64, "base64"), expected.length, {
    N: Number(n),
    r: Number(r),
    p: Number(p),
  });

  // Porovnání v konstantním čase -- délka odpovědi neprozradí,
  // kolik znaků hesla bylo správně.
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

// Hash, se kterým porovnáváme, když uživatel neexistuje. Ověření pak
// trvá stejně dlouho jako u existujícího účtu, takže ani podle času
// odpovědi nejde poznat, jestli bylo špatně jméno, nebo heslo.
export const DUMMY_PASSWORD_HASH = hashPassword(randomBytes(16).toString("hex"));
