// What a search failure may tell the server log, and what it may tell a client.

/** What may be logged about a failure: never the error object (an
 *  Elasticsearch error carries the request body and the cluster address) and
 *  never a message that can quote the query (and so the shopper's words). */
export function errorSummary(error: any) {
  return {
    name: error?.name,
    kind: error?.kind ?? error?.reason,
    status: error?.meta?.statusCode,
    type: error?.meta?.body?.error?.type,
  };
}

/** The text analyser's answer, as a client may see it in `isAnalyzed`: the
 *  found name, colour and size. Not the AI model's name, and one fixed
 *  sentence for every failure. The full error stays in the server log. */
export function publicAnalysis(analysis: any) {
  if (!analysis) return false;
  if (typeof analysis === "string" || analysis.error) {
    return "The text could not be analysed.";
  }
  const { name, color, size } = analysis;
  return {
    ...(name === undefined ? {} : { name }),
    ...(color === undefined ? {} : { color }),
    ...(size === undefined ? {} : { size }),
  };
}
