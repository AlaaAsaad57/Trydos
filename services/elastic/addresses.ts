// The delivery places of a country, read from Elasticsearch: its provinces, the
// addresses a text finds, and its border. Server only.
//
// Names are always the English ones, in every language: they are what a saved
// address stores. An Arabic word still finds its row.

import { elasticSearchClient } from "services/elastic/elasticsearch.config";
import { addresses_index, country_boundaries_index } from "services/elastic/INDEXES";

export type AddressPlace = {
  country?: string;
  province?: string;
  city?: string;
  town?: string;
  street?: string;
  building?: string;
  /** One point, or none. The pickers read it as a list. */
  coordinates: { lat: number; lon: number }[];
};

/** The picker's steps, top first: Province, District, Town, Street. */
export const PLACE_LEVELS = ["province", "city", "town", "street"] as const;

const MOST_RESULTS = 50;
const MOST_NAMES = 500;

/** What a row holds where it has no name. */
const NO_NAME = ["", "null", "Not Entered"];

const SEARCHED = ["province", "city", "town", "street", "building"].flatMap((field) => [field, `${field}_ar`]);

const inCountry = (iso: string) => ({ term: { country_iso: iso.toUpperCase() } });

const toPlace = (row: any): AddressPlace => ({
  country: row.country,
  province: row.province,
  city: row.city,
  town: row.town,
  street: row.street,
  building: row.building,
  coordinates: row.coordinates ? [row.coordinates] : [],
});

/** The index keeps Arabic words this way, but does not do it to a searched word. */
const asIndexed = (text: string) =>
  text
    .replace(/[\u064B-\u0652\u0640]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه");

/**
 * One step of the place picker: the names of the level below the picked ones
 * (province first). When nothing is known below them, the place itself, without
 * its building: the shopper never chose one.
 */
export async function listNextPlaces(
  iso: string,
  picked: string[],
): Promise<{ names: string[]; place: AddressPlace | null }> {
  const next = PLACE_LEVELS[picked.length];
  const response: any = await elasticSearchClient.search({
    index: addresses_index,
    size: 1,
    query: {
      bool: {
        filter: [inCountry(iso), ...picked.map((name, i) => ({ term: { [`${PLACE_LEVELS[i]}.keyword`]: name } }))],
      },
    },
    ...(next && {
      aggs: {
        names: {
          terms: { field: `${next}.keyword`, size: MOST_NAMES, order: { _key: "asc" }, exclude: NO_NAME },
        },
      },
    }),
  });
  const names = (response.aggregations?.names.buckets ?? []).map((bucket: any) => bucket.key);
  const row = response.hits?.hits[0]?._source;
  const place = picked.length && !names.length && row ? { ...toPlace(row), building: undefined } : null;
  return { names, place };
}

export const listProvinces = async (iso: string) => (await listNextPlaces(iso, [])).names;

/** The addresses that hold every word of the text, each word in any field. */
export async function searchAddresses(iso: string, text: string): Promise<AddressPlace[]> {
  // The index keeps pieces of 2 letters and more, so one letter finds nothing.
  const words = asIndexed(text)
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter((word) => word.length >= 2);
  if (!words.length) return [];

  const response: any = await elasticSearchClient.search({
    index: addresses_index,
    size: MOST_RESULTS,
    query: {
      bool: {
        filter: [inCountry(iso)],
        must: words.map((word) => ({ multi_match: { query: word, fields: SEARCHED } })),
      },
    },
  });
  return response.hits.hits.map((hit: any) => toPlace(hit._source));
}

/** The country's border, or null when the data has none for it. */
export async function readCountryBorder(iso: string): Promise<{ lat: number; lon: number }[] | null> {
  try {
    const { _source }: any = await elasticSearchClient.get({
      index: country_boundaries_index,
      id: iso.toUpperCase(),
    });
    // A GeoJSON polygon: its first ring is the outer line, as [longitude, latitude].
    return _source.boundary.coordinates[0].map(([lon, lat]: [number, number]) => ({ lat, lon }));
  } catch (error: any) {
    if (error?.meta?.statusCode === 404) return null;
    throw error;
  }
}
