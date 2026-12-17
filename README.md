# Organizing a large font library with RightFont + MCP

A repeatable process for turning several messy, overlapping font libraries into one
clean, tagged, deduplicated library, driven through the RightFont MCP server.

Written after doing it on a library of roughly 25,000 fonts. The gotchas are
reproducible; the structure is an opinion that worked.

---

## The short version

Don't merge libraries. **Create a new empty one and import everything into it.**
`import_fonts` deduplicates by content hash, so the merge happens for free.

Then, in this order:

```
1  measure            families, not fonts
2  find what's hidden  sources no font manager has indexed
3  create the target   outside any sync folder
4  import              in order of trust, first import wins
5  rebuild sets        by reference, never by re-importing
6  tag attributes      foundry, era, license status
7  dedupe              glyph count first
8  retire the old      sidebar only, keep the files
9  snapshot            ditto, not zip
```

Order matters. Dedupe before the sets exist and you can't tell which copy something
depends on, so you'll do it twice.

---

## The process

### 1. Measure

```js
list_libraries()
get_font_health({ limit: 3000 })
search_fonts({ families: true, limit: 1 })   // .total
```

Count **families**, not fonts. Font counts are inflated by the same typeface in multiple
formats, and by variable fonts shipped once per named instance. One typeface can appear as
a dozen byte-identical files under a dozen names.

### 2. Find what isn't loaded

The biggest source is usually something the font manager has never seen: an archive
folder, an old machine's backup, a project directory.

```bash
find ~ -type f \( -iname '*.otf' -o -iname '*.ttf' \) | wc -l
```

Also look for library bundles on disk that aren't in the sidebar. **Some contain no font
files at all** and only reference fonts elsewhere; importing the bundle is a no-op. Check
before assuming:

```bash
find "X.rightfontlibrary" -iname '*.otf' -o -iname '*.ttf' | wc -l   # 0 = reference library
```

### 3. Create the target library outside your sync folder

```js
create_library({ name: "STUDIO", location: "/Users/you/RightFont/Libraries" })
```

A font library is thousands of small files with a constantly rewritten journal: a worst
case for Dropbox or iCloud, which produce conflict copies and leave files as online-only
placeholders. Keep the live library local and **sync snapshots instead**.

### 4. Import in order of trust

```js
import_fonts({
  library: "STUDIO",
  paths: [source],
  include_subfolders: true,
  create_sets_from_folders: false
})
```

First import wins; later identical copies are skipped (`already_there`). Import your most
trusted, best-organized source first.

Use `create_sets_from_folders: true` **only** for directory trees a human organized.
Machine-made structure (A-Z bins, download slugs) is noise.

Expect high redundancy between sources. It's normal for a second library to be 90%+
already present.

### 5. Rebuild curated sets by reference

Resolve each source set to PostScript names, map those to refs in the new library, then
`create_font_set` / `add_fonts_to_font_set`.

**Never re-import a folder to populate a set.** It resurrects every duplicate you removed.

Expect set counts to shrink, and know that's correct: a set of 193 rows may be 127 distinct
identities plus 66 duplicate-format rows. Compare **distinct PostScript names**, not row
counts, or you'll chase losses that never happened.

### 6. Tag attributes

> **Sets = where a font lives.** One place, chosen by hand.
> **Tags = what a font is.** Many, applied by machine.

Foundry, era, license status and source are attributes, so they're tags. Build a folder per
foundry and you've committed to maintaining it by hand forever, and it will be wrong
within a month. Derive tags from metadata instead:

```js
search_fonts({ foundry: "Dinamo", library: "STUDIO", families: true })
tag_fonts({ font_refs: [...], tag: "Foundry/ABC Dinamo" })
tag_fonts({ font_refs: [...], tag: "Era/New-Wave" })
```

`foundries.json` is a starting list of ~116 foundries with query strings, country,
approximate founding year and a confidence field. It answers two questions from one pass:
what you own, and from the zero hits, **what you don't** - which is a more useful prompt
for buying than browsing.

### 7. Dedupe

See [RULES.md](RULES.md). The headline: rank by **glyph count**, not file format. A
260-glyph font and a 2,197-glyph font of the same name are not interchangeable, and format
alone can't tell them apart.

### 8. Retire the old libraries

Remove them from the sidebar; **don't delete the files**. Most "duplicate" and "version
conflict" warnings are a new library arguing with the stale ones still loaded beside it.
Removing them from the sidebar clears those warnings without deleting a single font, and
keeps a complete fallback until the new library has proven itself.

### 9. Snapshot

```bash
ditto -c -k --sequesterRsrc --keepParent STUDIO.rightfont STUDIO-YYYY-MM-DD.zip
```

**Not `zip`.** Classic Mac Type 1 fonts store their data in the resource fork, which `zip`
silently drops, producing an archive full of empty fonts. Verify by extracting one and
checking `..namedfork/rsrc` is non-zero.

---

## The structure

```
★ Picks        hand-made, small, the fonts you actually reach for
Projects       client work, one set per job
Themes         vibe-based groupings
Trials         trial-only material
Intake         new arrivals, dated, awaiting triage
Inbox          migration backlog - temporary, shrink it to nothing and delete it
```

| Tag axis | Purpose |
| -------- | ------- |
| `Foundry/<name>` | who made it |
| `Era/New-Wave`, `Era/Classic` | contemporary indie vs established |
| `Status/Trial-only` | a trial with no full version owned: a license gate |
| `Source/Gift`, `/Purchased`, `/Free` | how you got it |

`Inbox` is deliberately temporary: it holds the pre-existing mess during migration.
`Intake` is permanent and should stay near-empty. Keeping them separate is what stops the
backlog and the new arrivals blurring into one pile again.

---

## Contents

| File | What |
| ---- | ---- |
| [WORKFLOW.md](WORKFLOW.md) | The ongoing pipeline: discover, capture, intake, triage. What happens after the migration. |
| [RULES.md](RULES.md) | Rules for destructive operations. Read before deleting anything. |
| [GOTCHAS.md](GOTCHAS.md) | Undocumented API behavior that will bite you. |
| [foundries.json](foundries.json) | ~116 foundries with query strings, era, confidence. |
| [scripts/reliable-pager.js](scripts/reliable-pager.js) | `search_fonts` paging that doesn't silently truncate. |
| [scripts/dedupe.js](scripts/dedupe.js) | Glyph-count-first duplicate resolution with safety gates. |

## License

MIT. The foundry list is model knowledge plus observed metadata; corrections welcome.
