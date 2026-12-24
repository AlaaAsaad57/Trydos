import { NextRequest, NextResponse } from "next/server";
import { errorSummary } from "services/elastic/errorSummary";
import { LogServerError } from "utils/serverErrorReporter";

// Shared by the address routes. They are public: they read only the list of
// delivery places, and the shopper's country comes from the `x-country` header
// that fetchData sends on every call to our own server.

const HEADERS = { "Cache-Control": "no-store" };

export const answer = (body: object, status = 200) => NextResponse.json(body, { status, headers: HEADERS });

export const refuse = (status: number, message: string) => answer({ success: false, message }, status);

/** Run `read` for the page's country. A failure is logged, and its cause stays on the server. */
export async function forCountry(
  req: NextRequest,
  scenario: string,
  read: (iso: string) => Promise<NextResponse>,
): Promise<NextResponse> {
  const iso = req.headers.get("x-country") ?? "";
  if (!/^[a-z]{2}$/i.test(iso)) return refuse(400, "Send the country.");
  try {
    return await read(iso);
  } catch (error) {
    LogServerError({ scenario, country: iso, error: errorSummary(error) });
    return refuse(503, "Addresses are not available.");
  }
}
