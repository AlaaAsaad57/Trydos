import { NextRequest } from "next/server";
import { searchAddresses } from "services/elastic/addresses";
import { answer, forCountry, refuse } from "../_utils";

const LONGEST_QUERY = 100;

/** POST /api/addresses/search { query } -> { results: AddressPlace[] } */
export function POST(req: NextRequest) {
  return forCountry(req, "address search failed", async (iso) => {
    const query = (await req.json().catch(() => null))?.query;
    if (typeof query !== "string" || query.length > LONGEST_QUERY) {
      return refuse(400, "Send a query of up to 100 characters.");
    }
    return answer({ success: true, results: await searchAddresses(iso, query) });
  });
}
