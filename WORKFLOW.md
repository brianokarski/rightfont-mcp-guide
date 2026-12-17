# Keeping it clean: the ongoing workflow

The migration is the easy part. It happens once. The hard part is that six months later
you have another 400 fonts in Downloads and the library is drifting back toward the mess
you started with.

This is the steady state: how a font gets from "saw it on Are.na" to "tagged and findable",
and the small recurring passes that stop entropy winning.

---

## The pipeline

```
   DISCOVER          CAPTURE            INTAKE              TRIAGE           SETTLED
   feeds, news   →   drop zone      →   import to       →   tag and     →   Picks /
   foundry mail      _INTAKE/           Intake/YYYY-MM      decide          Projects /
   Are.na, FIU                          Status/Untriaged                    library at large
```

The whole thing rests on one idea: **a new font is never loose.** It is either in the drop
zone, in Intake waiting for triage, or filed. If it's nowhere, you will lose it, which is
how libraries become 11,000 fonts you can't navigate.

---

## 1. Discover

Nobody has a single feed for new type. Realistic sources:

| Source | How |
| ------ | --- |
| Fonts In Use, Typographica | real RSS, use any reader |
| Future Fonts | in-progress releases |
| Foundry newsletters | a mail label, read weekly |
| Are.na type channels | other people's curation |
| Google Fonts API | `search_google_fonts` for new additions |

Worth pairing with a **gap report**: run your foundry list against your library and look at
the zero hits. That tells you which foundries you own nothing from, which is a much better
prompt than browsing. See `foundries.json`.

## 2. Capture

One drop zone, no thinking required:

```
fonts/_INTAKE/            ← everything lands here: zips, folders, loose files
fonts/_INTAKE/_unzipped/  ← staging
```

The rule is that `_INTAKE` should be **empty most of the time**. If it isn't, there's work
to do. A folder that's always empty is a to-do list you can see from across the room.

## 3. Intake

```bash
# unzip everything, preserving structure
cd fonts/_INTAKE
for z in *.zip; do ditto -x -k "$z" "_unzipped/${z%.zip}"; done
```

```js
import_fonts({
  library: "STUDIO",
  paths: ["/path/to/fonts/_INTAKE"],
  include_subfolders: true,
  create_sets_from_folders: false,
  font_set: "Intake/2026-12"            // dated bucket
})
tag_fonts({ font_set: "Intake/2026-12", tag: "Status/Untriaged" })
```

Dedupe is automatic: `import_fonts` skips anything already present by content hash, so
re-downloading something you own costs nothing.

Dated buckets matter. `Intake/2026-12` tells you at a glance what's been sitting untriaged
since last year.

## 4. Triage

Per batch, not per font. Five questions:

1. **Do I already own it?** Check `get_font_health` for new duplicates.
2. **Who made it?** → `Foundry/<name>`, `Era/New-Wave` or `Era/Classic`
3. **How did I get it?** → `Source/Gift`, `Source/Purchased`, `Source/Free`, `Source/Trial`
4. **Is it a trial with no full version?** → `Status/Trial-only`, so future-you knows there's
   a license gate before client work
5. **Is it good?** → if yes, into `★ Picks`. If it's for a job, into `Projects/<client>`.
   Otherwise leave it in the library, tagged and findable.

Then drop `Status/Untriaged` and clear the dated bucket.

**Question 5 is the only one a machine can't do.** Everything above it should be automated;
that one is the whole point of the exercise. Taste doesn't delegate.

## 5. The sets

```
★ Picks        hand-made. small. the fonts you actually reach for.
Projects       client work, one set per job
Themes         vibe-based groupings (Cowboy, Pattern, Drawn…)
Trials         trial-only material
Intake         new arrivals, dated, awaiting triage
Inbox          migration backlog - temporary, should shrink to nothing and be deleted
```

> **Sets = where a font lives** (one place, chosen by hand).
> **Tags = what a font is** (many, applied by machine).

Foundry, era, license status and source are all *attributes*, so they are tags. The moment
you make a folder for a foundry you've committed to maintaining it by hand forever, and it
will be wrong within a month. We built foundry folders first and they were badly skewed:
one foundry showed 12 fonts when the library actually held 708.

`Inbox` is deliberately temporary. It exists to hold the pre-existing mess during migration,
and the goal is to empty and delete it. `Intake` is permanent, and should be near-empty.

## 6. Recurring passes

| When | What |
| ---- | ---- |
| Per intake | import, tag, triage, empty the drop zone |
| Monthly | `get_font_health` - new duplicates and conflicts |
| Monthly | re-run the foundry tagger so new arrivals get tagged |
| Quarterly | snapshot: `ditto -c -k --sequesterRsrc --keepParent STUDIO.rightfont backup.zip` |
| Quarterly | re-run the gap report; update the wishlist |
| Yearly | prune `Trials`, revisit `Status/Trial-only` |

## 7. Two backup tiers

They're different jobs, so don't conflate them.

**Disaster recovery.** A dated `ditto` snapshot in cloud storage. One immutable file, safe
to sync, captures sets and tags. Must use `ditto --sequesterRsrc`, not `zip`, or classic Mac
Type 1 fonts lose their resource forks and the backup is full of empty files.

**Working access.** A flat `export_fonts` of Picks and Projects to a plain cloud folder.
Real font files, no font manager needed, so you can grab one from any machine.

---

## The honest part

This only works if intake is cheap. If triage takes an hour, you'll skip it, the drop zone
will fill, and in two years you'll be doing another migration.

So keep the machine side fast and the human side small: let automation handle dedupe,
foundry, era and source tags, and reserve your attention for the single question it can't
answer, which is whether the font is any good.
