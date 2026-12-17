# Organizing a large font library with RightFont + MCP

A repeatable process for turning several messy, overlapping font libraries into one clean,
tagged, deduplicated library, driven through the RightFont MCP server.

Written after doing it on a library of roughly 25,000 fonts. The gotchas are reproducible;
the taxonomy is an opinion that worked.

**Decide the structure first.** Most font-library cleanups fail because they start by
moving files around and only discover the shape at the end. The shape is the easy part and
it's worth settling before anything is touched, because every later decision resolves to
"where does this go" and you want a one-word answer.

![The target structure: sets for where a font lives, tags for what it is](structure.svg)

---

# Part 1: The structure

## The one rule that drives everything

> **Sets are where a font lives.** One place, chosen by a human.
> **Tags are what a font is.** Many, applied by machine.

That single distinction decides every "should this be a folder?" argument you'll have.

A font has exactly one home: it's a pick, or it belongs to a client job, or it's waiting to
be sorted. A font has any number of attributes: who made it, what era, whether it's a trial,
how you got it. Attributes are tags. Always.

The failure mode is making folders out of attributes. Build a folder per foundry and you've
committed to maintaining it by hand forever, and it will be wrong within a month, because
the next import won't know your folders exist. Metadata-driven tags re-derive themselves
every time you run them.

**Test when unsure:** *could a machine work this out from the font file?* If yes, it's a
tag. If it needs taste or context, it's a set.

## The sets

```
★ Picks        the fonts you actually reach for
Projects       client work, one set per job
Themes         vibe-based groupings
Trials         trial-only material
Intake         new arrivals, dated, awaiting triage
Inbox          migration backlog, temporary
```

| Set | Job | Should be |
| --- | --- | --------- |
| **★ Picks** | Your real working set. The answer to "what do I actually use?" | Small. If it has 2,000 fonts it isn't picks. |
| **Projects** | One subset per client or job, so a project's type is reproducible later. | As many as you have jobs |
| **Themes** | Groupings by feel rather than function: Cowboy, Pattern, Drawn. | Loose, optional |
| **Trials** | Trial and unlicensed material kept deliberately, not accidentally. | Reviewed yearly |
| **Intake** | Where new fonts land, in dated buckets (`2026-12`). | Near-empty |
| **Inbox** | Holds the pre-existing mess during migration. | Shrinking to zero, then deleted |

**`Inbox` and `Intake` are different things and must not merge.** `Inbox` is a one-time
backlog with an end state: empty, then gone. `Intake` is permanent and should always be
nearly empty. Collapse them into one pile and you've rebuilt the problem you started with,
because there's no longer any difference between "old mess" and "arrived yesterday".

During migration, mirror your existing disk folders as sets inside `Inbox`. Not because
that structure is good, but because it makes the import auditable: you can see where every
font came from, and work through it folder by folder instead of facing 20,000 loose fonts.

## The tags

| Axis | Values | Derived from |
| ---- | ------ | ------------ |
| `Foundry/<name>` | one per foundry | font metadata (`foundry`, `manufacturer`) |
| `Era/` | `New-Wave`, `Classic` | a curated foundry list |
| `Status/` | `Trial-only`, `Untriaged` | family name plus whether a full version exists |
| `Source/` | `Gift`, `Purchased`, `Free`, `Trial` | you, at intake |

`Foundry/` is the one that makes a large library navigable. "Show me everything by Klim"
is the question you actually ask, and it cuts across every folder, library and decade the
fonts arrived through.

`Era/` is deliberately a separate axis from `Foundry/`, because they answer different
questions. A foundry founded in 2004 can ship new work constantly; one founded in 2017 can
sell revivals. Keeping them independent lets you ask for new work from established houses,
or everything from the new guard, by intersecting two tags.

`Status/Trial-only` earns its place: it marks fonts where a trial is the only copy you
have, so you know there's a license gate before the work starts rather than after.

## What this gives you

Three questions answerable in one click, which is the whole point:

- *What do I actually use?* → `★ Picks`
- *What do I own by this foundry?* → `Foundry/<name>`
- *What's waiting on me?* → `Intake`, `Status/Untriaged`

And one question answerable from the same foundry list, by looking at the **zero hits**:
*what don't I own?* That's a better prompt for buying than browsing.

---

# Part 2: Getting there

Don't merge libraries. **Create a new empty one and import everything into it.**
`import_fonts` deduplicates by content hash, so the merge happens for free.

```
1  measure             families, not fonts
2  find what's hidden   sources no font manager has indexed
3  create the target    outside any sync folder
4  import               in order of trust, first import wins
5  rebuild sets         by reference, never by re-importing
6  tag attributes       foundry, era, license status
7  dedupe               glyph count first
8  retire the old       sidebar only, keep the files
9  snapshot             ditto, not zip
```

Order matters. Dedupe before the sets exist and you can't tell which copy something
depends on, so you'll do it twice.

### 1. Measure

There are two measurements and they disagree: what the font manager thinks you have, and
what is actually on disk. **The gap between them is the interesting part**, and most of the
nasty surprises in this process are hiding in it.

**From the font manager**

```js
list_libraries()                              // how many, and which are stale
search_fonts({ families: true, limit: 1 })    // .total  <- the number that matters
search_fonts({ limit: 1 })                    // .total  fonts, for the ratio
get_font_health({ limit: 3000 })              // group by .kind
```

Count **families**, not fonts. Font counts are inflated by the same typeface in multiple
formats and by variable fonts shipped once per named instance; one typeface can appear as
a dozen byte-identical files under a dozen names. A fonts-to-families ratio much above ~3
means you have a duplicate problem, not a big collection.

For health, record the split by `kind`, then check **what each conflict is between**. A
large share are usually one library arguing with another stale one still loaded, not a
problem inside any single library. That number collapses on its own at step 8, so don't
plan work around it.

**From disk** (cheap, and catches things the API will not tell you)

```bash
# format census - decides your dedupe policy and your backup method
for e in otf ttf ttc woff woff2 dfont pfb; do
  printf "%-6s %s\n" ".$e" "$(find "$LIB" -iname "*.$e" | wc -l)"; done
find "$LIB" -type f ! -name "*.*" | wc -l        # extension-less: classic Mac suitcases

# sync placeholders: cloud files that look present but hold no bytes
find "$SRC" -type f -size 0 \( -iname '*.otf' -o -iname '*.ttf' \) | wc -l

# archives the importer cannot read into
find "$SRC" -iname "*.zip" | wc -l
```

Three things this surfaces that nothing else will:

- **Classic Mac Type 1 fonts** store their data in the resource fork, so the data fork is 0
  bytes. They look like empty files to every ordinary check. If you have them, `zip` will
  silently destroy your backups and you must use `ditto --sequesterRsrc` (step 9). Confirm
  with `stat -f %z "$f/..namedfork/rsrc"`.
- **Cloud placeholders** are genuinely empty. Distinguish them from the above before
  concluding anything is missing, and hydrate before importing or you'll import nothing.
- **Zip archives** are invisible to `import_fonts`, which does not read inside them.

**Size the duplicate problem**

Page every font once and group by PostScript name. This is the number that tells you how
much of the library is redundant, and it's worth having before you start rather than
discovering it at step 7:

```js
const byName = {};
rows.forEach(f => (byName[f.postscript_name] ||= []).push(f));
const dupes = Object.values(byName).filter(v => v.length > 1);
// dupes.length               distinct typefaces with more than one copy
// sum(v.length - 1)          redundant copies
```

**What not to measure yet:** per-font glyph counts. They're the right signal for *choosing*
between duplicates (step 7), but they cost one `get_font_info` call per font, so sample a
hundred for a feel and defer the full pass until you actually need it.

### 2. Find what isn't loaded

The biggest source is usually something the font manager has never seen: an archive
folder, an old machine's backup, a project directory.

```bash
find ~ -type f \( -iname '*.otf' -o -iname '*.ttf' \) | wc -l
```

Also look for library bundles on disk that aren't in the sidebar. **Some contain no font
files at all** and only reference fonts elsewhere; importing the bundle is a no-op:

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

```js
search_fonts({ foundry: "Dinamo", library: "STUDIO", families: true })
tag_fonts({ font_refs: [...], tag: "Foundry/ABC Dinamo" })
tag_fonts({ font_refs: [...], tag: "Era/New-Wave" })
```

`foundries.json` is a starting list of ~116 foundries with query strings, country,
approximate founding year and a confidence field.

### 7. Dedupe

See [RULES.md](RULES.md). The headline: rank by **glyph count**, not file format. A
260-glyph font and a 2,197-glyph font of the same name are not interchangeable, and format
alone can't tell them apart.

### 8. Retire the old libraries

Remove them from the sidebar; **don't delete the files**. Most "duplicate" and "version
conflict" warnings are a new library arguing with the stale ones still loaded beside it.
Removing them clears those warnings without deleting a single font, and keeps a complete
fallback until the new library has proven itself.

### 9. Snapshot

```bash
ditto -c -k --sequesterRsrc --keepParent STUDIO.rightfont STUDIO-YYYY-MM-DD.zip
```

**Not `zip`.** Classic Mac Type 1 fonts store their data in the resource fork, which `zip`
silently drops, producing an archive full of empty fonts. Verify by extracting one and
checking `..namedfork/rsrc` is non-zero.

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
