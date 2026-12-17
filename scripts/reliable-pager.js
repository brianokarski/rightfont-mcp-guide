/**
 * Reliable paging for RightFont MCP `search_fonts`.
 *
 * Why this exists: search_fonts silently returns `{}` once the response exceeds ~26 KB.
 * Not an error - an empty object that parses fine and looks like "no results". Any loop
 * that treats a short page as the end of the data will under-report, silently.
 *
 * This pager:
 *   - reads `total` first, so it knows when it's actually finished
 *   - advances by rows ACTUALLY returned, not by a fixed page size
 *   - halves the page size on an empty response, and grows back on success
 *   - never treats a short page as the end
 *   - has a hard call budget so it can't run away
 *
 * Usage:
 *   const { total, rows } = await readAll({ library: "STUDIO" });
 *   if (rows.length !== total) console.warn("incomplete read");
 */

const txt = r => (r?.content || []).map(c => c.text).filter(Boolean).join("\n");

async function call(tools, args) {
  try {
    const o = JSON.parse(txt(await tools.mcp__rightfont__search_fonts(args)));
    // families:true returns `families`, everything else returns `fonts` - no `fonts` key at all
    return (o && (o.fonts || o.families)) ? o : null;
  } catch {
    return null;
  }
}

export async function readAll(tools, base, { budget = 1200, startSize = 100 } = {}) {
  const key = base.families ? "families" : "fonts";
  const idKey = base.families ? "family" : "ref";

  const first = await call(tools, { ...base, limit: 1 });
  if (!first) return { total: -1, rows: [], complete: false };

  const total = first.total;
  const seen = new Map();
  (first[key] || []).forEach(x => seen.set(x[idKey], x));

  let offset = 0, size = startSize, spent = 1, stall = 0;

  while (seen.size < total && spent < budget) {
    const page = await call(tools, { ...base, limit: size, offset });
    spent++;

    if (!page) {                       // over the byte ceiling - back off
      if (size > 5) { size = Math.floor(size / 2); continue; }
      offset += 1; size = startSize;
      if (++stall > 40) break;
      continue;
    }

    const rows = page[key] || [];
    if (rows.length === 0) {           // genuinely nothing here; nudge past it
      offset += 1;
      if (++stall > 40) break;
      continue;
    }

    rows.forEach(x => seen.set(x[idKey], x));
    offset += rows.length;             // advance by what we got, not what we asked for
    stall = 0;
    if (rows.length === size && size < startSize) size = Math.min(startSize, size * 2);
  }

  return { total, rows: [...seen.values()], complete: seen.size >= total, calls: spent };
}

/** Family rows are much larger than font rows - start smaller. */
export const readAllFamilies = (tools, base, opts = {}) =>
  readAll(tools, { ...base, families: true }, { startSize: 30, ...opts });
