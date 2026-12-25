import { NextRequest } from "next/server";
import { listNextPlaces, PLACE_LEVELS } from "services/elastic/addresses";
import { answer, forCountry, refuse } from "../_utils";

/**
 * GET /api/addresses/places?in=Baghdad&in=Karkh -> { names: string[], place }
 *
 * `in` is a name already picked, province first. `names` are the choices of the
 * next level. When nothing is known below the picked names, `place` is the row.
 */
export function GET(req: NextRequest) {
  return forCountry(req, "address places read failed", async (iso) => {
    const picked = req.nextUrl.searchParams.getAll("in");
    if (picked.length > PLACE_LEVELS.length) return refuse(400, "Too many names.");
    return answer({ success: true, ...(await listNextPlaces(iso, picked)) });
  });
}
