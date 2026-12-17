# Undocumented behavior that will bite you

All observed on RightFont with its MCP server, December 2026. Each one cost real time or
nearly caused data loss.

---

## 1. `search_fonts` silently returns `{}` above ~26 KB

Not an error. Not a truncated list. An **empty object that parses fine and looks like
"no results"**.

```
limit= 50  → 13,261 bytes  ✓
limit=100  → 25,975 bytes  ✓
limit=120  →         2 bytes  ✗  "{}"
limit=500  →         2 bytes  ✗
```

Deterministic - ten identical calls gave identical results. The limit is in **bytes, not
rows**, so the safe page size changes with row width:

- ~100 **font** rows fit
- as few as **20 family rows** can fail, because `families: true` rows carry a
  `style_names` array and one family with 200 styles blows the budget alone

**Consequences:** any loop that treats a short page as "end of data" under-reports
silently. This produced a phantom "130 missing fonts" report, a set populated with 127 of
193 fonts, and three contradictory answers to the same query.

**Fix:** read `total` first, page small, halve on empty, and keep going until you have
`total` distinct refs. See [scripts/reliable-pager.js](scripts/reliable-pager.js).

---

## 2. The result key changes shape with `families: true`

```js
search_fonts({ families: true })  // → { total, returned, next_offset, families: [...] }
search_fonts({})                  // → { total, returned, next_offset, fonts:    [...] }
```

There is **no `fonts` key at all** in families mode. Reading `.fonts` gives `undefined`,
which looks like an empty result. `total` also changes meaning - one Klim query returned
`total: 28` (families) vs `total: 297` (fonts).

---

## 3. `merge_families` works, but only in the UI

It returns success and genuinely writes `family.set_fonts` records into the library
journal, correctly deriving style names. The merge is real and visible in RightFont.

But **`search_fonts` and `get_font_info` ignore the override layer** and keep reporting
raw file metadata. So you cannot verify or build on a merge via the API.

Also: derived style names inherit source naming quirks. `Phosphor-Bold` merged under
`Phosphor` becomes style `-Bold`, hyphen included.

---

## 4. RightFont only holds ~100 pending confirmations

Destructive calls queue a confirmation sheet. Fire more than ~100 within a few seconds and
**the earlier ones are silently dropped** - no error, no warning.

We issued 725 `delete_font_set` calls; 100 survived, 625 vanished.

**Fix:** batch into tools that accept many refs at once. `remove_fonts({ font_refs: [...] })`
takes thousands in a single call and produces one confirmation.

---

## 5. Deleting a child set strips the parent's membership

A parent set whose fonts live in its children keeps **zero** fonts once the children are
deleted. The fonts stay in the library, but the parent is empty.

We pruned 2,787 nested sets and emptied 19 foundry sets as a side effect
(Linotype 2,622 → 0).

**Fix:** repopulate the parent before or after, e.g. re-import the folder targeting the
parent set - then dedupe again, because that reimport brings copies back.

---

## 6. `create_sets_from_folders` can silently skip

On a large import (24,451 files) it reported success and created **no sets**. Re-running
the same call afterwards created them correctly.

**Fix:** verify `font_set_count` after any structural write. Never trust the return value.

---

## 7. Classic Mac fonts look like 0-byte files

Type 1 Mac fonts (`LWFN`) store data in the **resource fork**. The data fork is 0 bytes, so
`stat -f %z` and most "is this file empty?" checks report them as empty.

```bash
stat -f %z "$f"                    # 0
stat -f %z "$f/..namedfork/rsrc"   # 28885   ← the actual font
```

We had 11,111 of these. They are fine.

**Two consequences:**
- Don't use data-fork size to detect sync placeholders. Check the resource fork too.
- **`zip` does not preserve resource forks.** Backing up with plain `zip` silently
  produces an archive full of empty fonts. Use:
  ```bash
  ditto -c -k --sequesterRsrc --keepParent SOURCE backup.zip
  ```
  Verify by extracting one and checking `..namedfork/rsrc` is non-zero.

---

## 8. Reference libraries contain no fonts

Some `.rightfontlibrary` bundles hold only metadata and point at font files elsewhere on
disk. Importing the bundle imports nothing. Check:

```bash
find "X.rightfontlibrary" -iname '*.otf' -o -iname '*.ttf' | wc -l   # 0 → reference library
```

Their set structure is still worth reading - membership is UUID lists in
`metadata/fontlists/*`, resolving to records in `metadata/fonts/*` (JSON, not plist).

---

## 9. "Duplicate" and "version conflict" mean less than they sound

Of 100 sampled `version_conflict` groups, only **38 had genuinely different version
strings**. The rest were the same build in multiple files. And a large share of warnings
were a library arguing with *other loaded libraries* - retiring four stale libraries took
critical issues from **244 to 0** without deleting a single font.

Check what the conflict is actually *between* before acting on the count.

---

## 10. Trial fonts split a family differently from the full version

A trial often ships a sub-family as its own family, while the licensed version keeps it as
a style:

```
trial:    family "ABC Walter Neue Unlicensed Trial"   style "Normal"
full:     family "ABC Walter"                          style "Neue Normal"
```

Naive family-name matching concludes you don't own the full version when you do. Match on
`family + style`, normalized, with trial words stripped.

---

## 11. Set counts legitimately shrink on migration

A source set of 193 "fonts" became 127. Not data loss - the original held 66 duplicate-format
rows of the same identities. Compare **distinct PostScript names**, not row counts, or
you'll chase phantom losses. We did.

---

## 12. If the importer rejects another app's backup, read its database directly

`find_other_apps({ backup })` and `import_from_other_apps({ backup })` are the supported
way to read a FontExplorer X backup. They can fail on older backups:

```
{"error":"That file isn't a FontExplorer X backup, or it is damaged (or the disk is full)."}
```

Same error for the `.fexbackup` file and for its unpacked folder. But a `.fexbackup` is
just a zip, and inside it is a plain SQLite database:

```bash
ditto -x -k backup.fexbackup /tmp/fex
sqlite3 /tmp/fex/FontDatabase.db ".tables"
```

The organization lives in two tables:

| Table | What |
| ----- | ---- |
| `sourceItems` | the sets: `serialID`, `title`, `parentSerialID`, `type` (7 = user set) |
| `setContainers` | membership: `serialID` to `containerID` |
| `containers` | the fonts: `path`, `familyName`, `designer`, `manufacturer`, `version` |

```sql
SELECT s.title, COUNT(sc.containerID) AS n
FROM sourceItems s
LEFT JOIN setContainers sc ON sc.serialID = s.serialID
WHERE TRIM(COALESCE(s.title,'')) <> ''
GROUP BY s.serialID HAVING n > 0 ORDER BY n DESC;
```

This recovered roughly 230 hand-made sets from a ten-year-old backup that the supported
importer would not open. Worth trying before writing off an old library: the curation is
usually the valuable part, not the font files, and it's often sitting in a readable
database.

The same logic applies to RightFont's own older-format libraries, where sets are JSON
(not plist) at `metadata/fontlists/*`, resolving to font records in `metadata/fonts/*`.
