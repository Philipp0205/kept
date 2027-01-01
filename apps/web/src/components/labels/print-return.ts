/**
 * Where "Your own sheets and printers" returns to: the print builder's own /labels search, carried
 * in `from` as a query string. Only the builder's known keys survive the round trip, so a
 * hand-made `from` can never name another path or an outside address.
 */
type PrintReturn = {
  loc?: string;
  things?: string;
  places?: string;
  unprinted?: 1;
  place?: string;
  kind?: 'places';
  blank?: number;
};

const TEXT_KEYS = ['loc', 'things', 'places', 'place'] as const;

/** The builder's search as the `from` value, or undefined when it holds no source. */
export function printReturnOf(search: Record<string, unknown>): string | undefined {
  const out = new URLSearchParams();
  for (const key of [...TEXT_KEYS, 'unprinted', 'kind', 'blank'] as const) {
    const v = search[key];
    if (v !== undefined && v !== null && v !== '') out.set(key, String(v));
  }
  return out.has('loc') ? out.toString() : undefined;
}

/** The /labels search a `from` value stands for; undefined when missing or not a builder source. */
export function parsePrintReturn(from: unknown): PrintReturn | undefined {
  if (typeof from !== 'string' || from.length === 0 || from.length > 20_000) return undefined;
  const q = new URLSearchParams(from);
  const loc = q.get('loc');
  if (!loc) return undefined;
  const out: PrintReturn = { loc };
  for (const key of ['things', 'places', 'place'] as const) {
    const v = q.get(key);
    if (v) out[key] = v;
  }
  if (q.get('unprinted') === '1') out.unprinted = 1;
  if (q.get('kind') === 'places') out.kind = 'places';
  const blank = Number(q.get('blank'));
  if (Number.isInteger(blank) && blank > 0) out.blank = blank;
  return out;
}
