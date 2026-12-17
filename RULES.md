# Rules for destructive font operations

Every rule below exists because the opposite happened and had to be undone.

---

### 1. Never delete a font whose metadata is unreadable
If `family`, `glyph_count` or `version` comes back missing/null/undefined - **exclude it**.
Don't group it, don't guess, don't "probably".

### 2. Never build a match key that can contain `undefined`
```js
const key = `${o.family}|${o.style}|${o.glyph_count}|${o.version}`;   // ☠️
```
Fonts with unparseable metadata all collapse into `undefined|undefined|0|` and look like
copies **of each other**. This can queue unrelated fonts for deletion. Filter first, then group:
```js
const good = rows.filter(o => o.family && o.glyph_count != null);
```

### 3. Print the full list and read it before executing
Every destructive rule used in this project produced at least one wrong entry. **All of
them were caught by reading the output, none by trusting the rule.** If the list is too
long to read, sample it and group by family - patterns show up fast.

### 4. Rank duplicates by glyph count first, format second
Format alone is a bad signal. It kept a **260-glyph** Helvetica-Bold over a **2,197-glyph**
one, because both were valid and the rule only compared extensions.

```js
copies.sort((a, b) =>
  b.glyph_count - a.glyph_count ||        // fullest wins
  FORMAT_RANK[a.fmt] - FORMAT_RANK[b.fmt] // then OTF > TTF > suitcase > Type 1
);
```
A 260-glyph font is Latin-only; the 2,197-glyph version has the full character set. Picking
the wrong one means text silently falls back to another face.

### 5. Curated-set membership PROTECTS, never PROMOTES
It's tempting to keep the copy a set already references, so the set doesn't lose a member.
But if you let that outrank quality, webfonts in a "Web Fonts" set will beat the real
desktop OTFs. Get this backwards and you will queue thousands of real OTFs for deletion in favor of
`.woff` files.

Membership may only veto a removal. Quality decides the keeper. If the keeper isn't the
set's member, add it to the set afterwards.

### 6. Build sets by reference, never by re-importing a folder
`import_fonts` targeting a set will re-add duplicates you already removed. This silently resurrects fonts you already removed. Use `add_fonts_to_font_set` with refs.

### 7. Export before removing anything you might want as a file
Webfonts, trials, odd formats - `export_fonts` to a plain folder first, verify the files
are real and non-zero, *then* remove from the library.

### 8. Leave system and Adobe Fonts overlaps alone
Use the font manager's **Ignore**, not Trash. Subscription fonts aren't yours to delete,
and your copy is sometimes the better one (a local copy is sometimes newer or has more glyphs than the subscription one).

### 9. Structure first, dedupe second
Dedupe before the sets exist and you can't tell which copy something depends on. Build the
set structure, *then* dedupe with set membership as a protection list.

### 10. Verify after every structural write
Reads in this API do not reliably reflect writes (`merge_families`), and writes sometimes
report success without acting (`create_sets_from_folders`). Re-read the thing you changed.

---

## A reasonable order of operations

1. Measure - families, not fonts
2. Find unloaded sources on disk
3. Create the target library outside any sync folder
4. Import in order of trust (first import wins)
5. Rebuild curated sets **by reference**
6. Tag attributes (foundry, era, license status)
7. **Then** dedupe - glyph count first, protections on
8. Retire the old libraries from the sidebar (don't delete yet)
9. Snapshot with `ditto --sequesterRsrc`
10. Keep the old sources archived until the new library has proven itself
