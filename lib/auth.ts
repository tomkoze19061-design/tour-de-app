import { getUserFromRequest } from "@/lib/session";

// Autorizace operací, které mění data (POST, PUT, DELETE u zastávek,
// linek, tras a spojů).
//
// Od fáze 5 už neplatí sdílený API klíč z fází 2 a 3. Požadavek musí
// nést platný token přihlášeného správce ("Authorization: Bearer <token>"),
// který vydává POST /api/v1/auth/login. Chybějící, neplatný, prošlý
// i odhlášený token => false a endpoint vrátí 401 dřív, než cokoliv změní.
export function isAuthorized(request: Request): boolean {
  return getUserFromRequest(request) !== null;
}
