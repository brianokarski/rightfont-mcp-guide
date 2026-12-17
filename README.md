# Taming a huge font library with RightFont + MCP

Notes from merging **11,005 fonts across 5 messy libraries** into one clean library of
**~24,600 fonts / ~9,100 families**, driven almost entirely through the RightFont MCP
server from an AI agent.

It went from "I don't know what I own" to a tagged, deduplicated, single-source library in
about a day. Most of that time was spent discovering things that aren't in any
documentation - which is what this repo is for.

> Written after one large migration on one machine. Some of it is specific to that
> library; the API gotchas are reproducible, the judgment calls are opinions. Treated
> as a starting point, not gospel.

---

## The one-paragraph version

Don't merge libraries. **Build a new empty one and import everything into it** -
`import_fonts` deduplicates by content hash, so the merge happens for free. Then rebuild
your curated sets *by reference*, convert anything that describes a font (foundry, era,
license status) into **tags rather than folders**, and only then dedupe. Doing it in the
other order makes you redo the dedupe, which we did, twice.

---

## Method

### 1. Measure before touching anything
```js
list_libraries()                                   // what's actually loaded
get_font_health({ limit: 3000 })                   // duplicates, conflicts, clashes
search_fonts({ families: true, limit: 1 })         // .total = family count
```
Count **families**, not fonts. Font counts are inflated by duplicate formats and by
variable fonts shipped once per named instance (we found one typeface present as 12
byte-identical files under 12 different names).

### 2. Find what isn't loaded
The real discovery is usually outside the font manager. In our case **10,284 fonts** sat
in a single archive folder that no font manager had ever indexed, more than the entire
loaded library. Look for folders named like old backups, or anything prefixed to sort to
the top or bottom of a directory listing.

```bash
find ~ -type f \( -iname '*.otf' -o -iname '*.ttf' \) | wc -l
```

Also check for `.rightfontlibrary` bundles on disk that aren't in the sidebar. **Some
contain no font files at all** - they're *reference* libraries pointing at sibling
folders. Importing the bundle is a no-op; import the folder instead.

### 3. Create the target library OUTSIDE your sync folder
```js
create_library({ name: "STUDIO", location: "/Users/you/RightFont/Libraries" })
```
A font library is thousands of small files with a constantly-rewritten journal. That is a
worst case for Dropbox/iCloud. In one case sync had produced 13 conflict copies of a
manifest and left 30,617 files as online-only placeholders. Keep the live library local
and sync **snapshots** instead.

### 4. Import in order of trust
```js
import_fonts({ library: "STUDIO", paths: [src], include_subfolders: true,
               create_sets_from_folders: false })
```
First import wins; later identical copies are skipped (`already_there`). Measured dedupe
rates on our sources: one library was **94% redundant** (2,058 files → 127 new fonts),
another **100%** (every file already present).

Use `create_sets_from_folders: true` only for folders a human organized. Machine-made
structure (A-Z bins, download slugs) is noise.

### 5. Rebuild curated sets by reference
Resolve each source set to PostScript names, map those to refs in the new library, and
`create_font_set` / `add_fonts_to_font_set`.

**Do not re-import a folder to populate a set.** It resurrects every duplicate you just
removed. We did this and silently re-added 1,830 fonts.

Expect set counts to *shrink*, and that's correct: a set of 193 "fonts" was 127 distinct
identities plus 66 duplicate-format rows.

### 6. Tags for attributes, sets for location
> **Sets = where a font lives** (one place, chosen by hand).
> **Tags = what a font is** (many, applied by machine).

Foundry is an attribute, so it's a tag. We initially built foundry *folders* from
directory names and the result was badly skewed - `Foundry/Dinamo` had 12 fonts because
that folder was small, while the library actually held **708** Dinamo fonts. Metadata-driven
tagging fixed it:

```js
search_fonts({ foundry: "Dinamo", library: "STUDIO", families: true })
tag_fonts({ font_refs: [...], tag: "Foundry/ABC Dinamo" })
tag_fonts({ font_refs: [...], tag: "Era/New-Wave" })
```

`foundries.json` in this repo is a curated list of ~116 foundries with query strings,
country, approximate founding year and a confidence field. It drives both halves of the
job: what you own, and - from the zero-hits - **what you don't**, which turns out to be a
genuinely useful "what am I missing" report.

### 7. Dedupe last
See [RULES.md](RULES.md). The short version: rank by **glyph count**, not file format.

---

## What we actually found

| | Before | After |
|---|---|---|
| Fonts | 11,005 | ~24,600 |
| Families | 2,499 | ~9,100 |
| Libraries | 5 | 1 |
| Critical health issues | 244 | 0 |

The font count went *up* because ~6,800 families were sitting uninstalled where nothing
could see them. Deduplication removed ~8,000 redundant copies along the way.

---

## Repo contents

| File | What |
| ---- | ---- |
| [WORKFLOW.md](WORKFLOW.md) | The ongoing pipeline: discover, capture, intake, triage. What to do after the migration. |
| [RULES.md](RULES.md) | Hard rules for destructive operations. Read before deleting anything. |
| [GOTCHAS.md](GOTCHAS.md) | Undocumented API behavior that will bite you. |
| [foundries.json](foundries.json) | ~116 foundries with query strings, era, confidence. |
| [scripts/reliable-pager.js](scripts/reliable-pager.js) | `search_fonts` paging that doesn't silently truncate. |
| [scripts/dedupe.js](scripts/dedupe.js) | Glyph-count-first duplicate resolution with safety gates. |

## License

MIT. The foundry list is model knowledge plus observed metadata - corrections welcome.
