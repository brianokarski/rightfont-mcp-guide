/**
 * Duplicate resolution for a RightFont library.
 *
 * Ranks copies by GLYPH COUNT first, format second. Never the other way round -
 * format-first once kept a 260-glyph Helvetica-Bold over a 2,197-glyph one.
 *
 * Safety gates (see RULES.md - each exists because it was once violated):
 *   - fonts with unreadable metadata are EXCLUDED, never grouped
 *   - the match key can never contain `undefined`
 *   - curated-set membership only PROTECTS a copy, never promotes it
 *   - webfonts are never removed (export them instead)
 *   - nothing is removed that ranks BETTER than the keeper
 *
 * This produces a plan. Print it, read it, and only then execute.
 */

const txt = r => (r?.content || []).map(c => c.text).filter(Boolean).join("\n");

export const FORMAT_RANK = {
  otf: 1, otc: 2, ttf: 3, ttc: 4,
  "resource-sfnt": 5, dfont: 5, suit: 5,   // Mac suitcases
  lwfn: 6, pfb: 6, type1: 6,               // Type 1
  woff: 9, woff2: 9,                       // never the keeper, never removed
};
const rank = f => FORMAT_RANK[(f || "").toLowerCase()] ?? 7;

/**
 * @param groups  [{ title }]  e.g. get_font_health().issues
 * @param protectedRefs  Set of refs in hand-made sets - vetoes removal only
 * @returns { plan: [{ref, drop, keep, family, style}], refused: number }
 */
export async function planDedupe(tools, { library, groups, protectedRefs = new Set() }) {
  const plan = [];
  let refused = 0;

  for (const g of groups) {
    let page;
    try {
      page = JSON.parse(txt(await tools.mcp__rightfont__search_fonts(
        { query: g.title, library, limit: 20 })));
    } catch { continue; }

    const rows = page?.fonts || [];
    if (rows.length < 2) continue;   // single copy here → conflict is with system/Adobe; leave it

    const infos = await Promise.all(
      rows.map(f => tools.mcp__rightfont__get_font_info({ font_ref: f.ref }).catch(() => null)));

    const copies = infos.map((x, i) => {
      try {
        const o = JSON.parse(txt(x));
        // RULE 1 - unreadable metadata is excluded, not guessed at
        if (!o.family || o.glyph_count == null) { refused++; return null; }
        return {
          ref: rows[i].ref,
          glyphs: o.glyph_count,
          version: String(o.version || ""),
          fmt: (o.format || "").toLowerCase(),
          family: o.family,
          style: o.style || "",
        };
      } catch { refused++; return null; }
    }).filter(Boolean);

    if (copies.length < 2) continue;

    // RULE 2 - group only on fields guaranteed present
    const buckets = {};
    for (const c of copies) {
      const key = `${c.family}|${c.style}|${c.glyphs}|${c.version}`;
      (buckets[key] = buckets[key] || []).push(c);
    }

    for (const bucket of Object.values(buckets)) {
      if (bucket.length < 2) continue;

      // RULE 4 - glyphs first, format second
      bucket.sort((a, b) => b.glyphs - a.glyphs || rank(a.fmt) - rank(b.fmt));
      const keep = bucket[0];

      for (const c of bucket.slice(1)) {
        if (/woff/.test(c.fmt)) continue;              // RULE 7 - export, don't delete
        if (protectedRefs.has(c.ref)) continue;        // RULE 5 - protect only
        if (rank(c.fmt) < rank(keep.fmt)) continue;    // never drop something better
        plan.push({
          ref: c.ref, family: c.family, style: c.style,
          drop: `${c.glyphs}g ${c.fmt}`, keep: `${keep.glyphs}g ${keep.fmt}`,
        });
      }
    }
  }

  return { plan, refused };
}

/** Print it. Read it. This is rule 3 and it is not optional. */
export function printPlan({ plan, refused }) {
  console.log(`removals: ${plan.length}   refused (unreadable metadata): ${refused}`);
  const byFamily = {};
  for (const p of plan) byFamily[p.family] = (byFamily[p.family] || 0) + 1;
  Object.entries(byFamily).sort((a, b) => b[1] - a[1]).slice(0, 30)
    .forEach(([f, n]) => console.log(`  ${String(n).padStart(4)}  ${f}`));
  const upgrades = plan.filter(p => parseInt(p.drop) < parseInt(p.keep));
  console.log(`\n${upgrades.length} are a strictly inferior file:`);
  upgrades.slice(0, 15).forEach(p =>
    console.log(`   ${p.family}/${p.style}: drop ${p.drop} → keep ${p.keep}`));
}
