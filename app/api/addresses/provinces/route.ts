import { NextRequest } from "next/server";
import { listProvinces } from "services/elastic/addresses";
import { answer, forCountry } from "../_utils";

/** GET /api/addresses/provinces -> { data: string[] } */
export function GET(req: NextRequest) {
  return forCountry(req, "address provinces read failed", async (iso) =>
    answer({ success: true, data: await listProvinces(iso) }),
  );
}
