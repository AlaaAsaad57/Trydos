import { NextRequest } from "next/server";
import { readCountryBorder } from "services/elastic/addresses";
import { answer, forCountry, refuse } from "../_utils";

/** GET /api/addresses/border -> the page's country's border; 404 when the data has none. */
export function GET(req: NextRequest) {
  return forCountry(req, "country border read failed", async (iso) => {
    const coordinates = await readCountryBorder(iso);
    if (!coordinates) return refuse(404, "No border for this country.");
    return answer({ success: true, country: { boundary: { coordinates } } });
  });
}
