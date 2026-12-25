import { LogServerError } from "utils/serverErrorReporter";

/**
 * The details of a listing's filter menu, read once.
 *
 * Each menu entry (a brand, a store, a category) has a count and details: a
 * name, an icon, a slug. The index has no list of brands. The details of a
 * brand are stored inside every product record of that brand. So the query
 * holds a "lookup" (`top_hits`) per entry: it picks the entry's first product
 * and takes the details from it.
 *
 * THE COST. To take three small fields, the search server opens the whole
 * record. A record holds the search vectors: 133 KB at the median, up to
 * 2.6 MB (staging, 2026-12-25). An "all products" page has about 500 entries,
 * so the server opened about 500 records: 2.7 s of a 2.8 s query.
 *
 * WHAT THIS DOES. The same query runs, and every lookup makes the same pick,
 * but opens nothing: it answers which record, and which place in that record's
 * list. Then one request reads those records, each once, and only the lists
 * the lookups use. The entries often share a record, so about 500 picks are
 * about 65 records. The details are put back where the lookups would have put
 * them: the caller gets the answer in the same shape as from the one request.
 *
 * ONLY THE FIRST PICK. A lookup with no `size` returns three picks. Every
 * reader of the listing's lookups takes the first (`hits.hits[0]`), so the
 * light lookup asks for one.
 */

type Search = (query: any) => Promise<any>;

/** The helper that names the record of a pick inside a list. Removed from the answer. */
const RECORD = "__record";

/** The list a part's lookups are inside (`custom_brands`), or null for the record itself. */
const listOf = (part: any, list: string | null): string | null =>
  part.nested
    ? part.nested.path
    : part.reverse_nested
      ? part.reverse_nested.path ?? null
      : list;

/**
 * The fields a lookup asks for, as they are named in the place it reads:
 * `custom_brands.name` inside the list `custom_brands` is `name`.
 * Null for a lookup this file does not make light: one with its own order, or
 * one whose fields are not plain first-level names. Such a lookup stays as it
 * was built.
 */
function fieldsOf(lookup: any, list: string | null): string[] | null {
  const includes = lookup._source?.includes;
  if (!Array.isArray(includes) || lookup._source.excludes || lookup.sort) return null;
  const fields: string[] = [];
  for (const path of includes) {
    if (list && !String(path).startsWith(`${list}.`)) return null;
    const field = list ? String(path).slice(list.length + 1) : String(path);
    if (!/^\w+$/.test(field)) return null;
    fields.push(field);
  }
  return fields;
}

/**
 * The same aggregations with light lookups. `read` collects the record fields
 * the second request must bring.
 */
function lighten(aggs: any, list: string | null, read: Set<string>): any {
  const light: any = {};
  for (const [name, part] of Object.entries<any>(aggs)) {
    const fields = part.top_hits ? fieldsOf(part.top_hits, list) : null;
    if (fields) {
      light[name] = { top_hits: { ...part.top_hits, size: 1, _source: false } };
      if (list) {
        // A pick inside a list comes back with its place in the list, but
        // with no record id (Elasticsearch 8.19). The lookup orders by the
        // record's score, so the best record of the same entry is the
        // record of that pick. `top_metrics` reads its id with no lookup of
        // its own: a second lookup here doubled the request's time.
        light[name + RECORD] = {
          reverse_nested: {},
          aggs: {
            pick: { top_metrics: { metrics: [{ field: "id" }], sort: { _score: "desc" } } },
          },
        };
        read.add(list);
      } else {
        fields.forEach((field) => read.add(field));
      }
      continue;
    }
    light[name] = part.aggs
      ? { ...part, aggs: lighten(part.aggs, listOf(part, list), read) }
      : part;
  }
  return light;
}

type Pick = { hit: any; fields: string[]; recordId: string | undefined };

/** The record id the helper found. A record's `id` field is its `_id`; if it ever
 *  is not, the record is not found and the one-request query runs. */
const recordIdOf = (helper: any): string | undefined => {
  const id = helper?.pick?.top?.[0]?.metrics?.id;
  return id === undefined || id === null ? undefined : String(id);
};

/** Every light lookup's pick in the answer. Takes the helper entries out on the way. */
function picksOf(aggs: any, answer: any, list: string | null, picks: Pick[] = []): Pick[] {
  for (const [name, part] of Object.entries<any>(aggs)) {
    const got = answer?.[name];
    if (!got) continue;
    const fields = part.top_hits ? fieldsOf(part.top_hits, list) : null;
    if (fields) {
      const record = answer[name + RECORD];
      delete answer[name + RECORD];
      const hit = got.hits?.hits?.[0];
      if (hit && hit._source === undefined) {
        picks.push({ hit, fields, recordId: hit._id ?? recordIdOf(record) });
      }
    } else if (part.aggs) {
      const inside = listOf(part, list);
      const buckets = Array.isArray(got.buckets)
        ? got.buckets
        : got.buckets
          ? Object.values(got.buckets)
          : [got];
      for (const bucket of buckets) picksOf(part.aggs, bucket, inside, picks);
    }
  }
  return picks;
}

/** Puts a pick's details on it, from its record. False when the record cannot give them. */
function fill({ hit, fields, recordId }: Pick, records: Map<string, any>): boolean {
  const record = recordId === undefined ? undefined : records.get(recordId);
  if (!record) return false;
  const place = hit._nested;
  // A list inside a list: no lookup of the listing reads one.
  if (place?._nested) return false;
  let from = record;
  if (place) {
    const stored = record[place.field];
    from = (Array.isArray(stored) ? stored : [stored])[place.offset];
  }
  if (!from || typeof from !== "object") return false;
  hit._source = Object.fromEntries(
    Object.entries(from).filter(([field]) => fields.includes(field)),
  );
  hit._id = recordId;
  return true;
}

/**
 * Runs a search whose aggregations hold lookups, and gives the answer the
 * query as built would give. A query with no lookups goes out as it is.
 *
 * `search` sends one request to the search server. An error from it is the
 * caller's to handle, as before.
 */
export async function searchWithFacetDetails(search: Search, query: any): Promise<any> {
  const read = new Set<string>();
  const lightAggs = query?.aggs ? lighten(query.aggs, null, read) : null;
  if (!read.size) return search(query);

  const answer = await search({ ...query, aggs: lightAggs });
  const picks = picksOf(query.aggs, answer.aggregations, null);
  if (!picks.length) return answer;

  const ids = [...new Set(picks.map((pick) => pick.recordId).filter((id) => id !== undefined))];
  const records = new Map<string, any>();
  if (ids.length) {
    const request: any = {
      size: ids.length,
      _source: [...read].sort(),
      track_total_hits: false,
      query: { ids: { values: ids } },
    };
    // The same snapshot as the picks, so a record cannot change in between.
    // A request inside a snapshot names no index.
    if (query.pit) request.pit = { ...query.pit, id: answer.pit_id ?? query.pit.id };
    else request.index = query.index;
    const found = await search(request);
    for (const hit of found?.hits?.hits || []) records.set(String(hit._id), hit._source);
    if (query.pit && found?.pit_id) answer.pit_id = found.pit_id;
  }

  const missing = picks.filter((pick) => !fill(pick, records));
  if (missing.length) {
    // With no snapshot, a record can go between the two requests. A menu entry
    // with no name is worse than a slow page: ask the way the query was built.
    LogServerError({
      scenario: "facetDetails: a picked record could not be read, one-request query used",
      picks: picks.length,
      missing: missing.length,
    });
    return search(query);
  }
  return answer;
}
