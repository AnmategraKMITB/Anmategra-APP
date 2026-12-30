# Seeding data

## Files

| file                                  | status         | purpose                                                                                                   |
| ------------------------------------- | -------------- | --------------------------------------------------------------------------------------------------------- |
| `lembaga-official.csv`                | committed      | real institution accounts — consumed by `bun run db:seed-lembaga`                                         |
| `raw/lembaga-<date>.json`             | committed      | raw capture of the kemahasiswaan.itb.ac.id registry                                                       |
| `raw/merge-report.csv`                | committed      | xlsx ↔ CSV match report (provenance for every patched field)                                              |
| `raw/*.xlsx`                          | **gitignored** | official KM ITB database — contains officers' personal data (NIM, personal email, WhatsApp); never commit |
| other `*.csv` (via `generate_csv.py`) | committed      | dev-only Faker fixtures for `bun run db:seed`                                                             |

## `lembaga-official.csv` format

| column          | required      | notes                                                                                                                             |
| --------------- | ------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `email`         | yes           | rows without email are skipped by the seed with a named warning                                                                   |
| `name`          | yes           |                                                                                                                                   |
| `acronym`       | no            | short name / nama singkatan, e.g. `HMTG` (max 50 chars); blank leaves any existing value alone                                    |
| `description`   | no            | neutral factual Indonesian, 1–2 sentences                                                                                         |
| `founding_date` | no            | ISO date; unknown stays null (column nullable since migration `0017`)                                                             |
| `type`          | yes           | `Himpunan` / `UKM` / `Kepanitiaan` / `BSO` (`BSO` added in migration `0018`)                                                      |
| `major`         | Himpunan only | official program-studi name from the KM ITB database                                                                              |
| `field`         | UKM only      | official Fokus Rumpun: `Agama`, `Pendidikan`, `Kajian`, `Media`, `Olahraga dan Kesehatan`, `Seni`, `Budaya`, `Budaya - Paguyuban` |
| `member_count`  | no            | official headcount; stored in `official_member_count`, never in `member_count` (owned by a trigger)                               |

## Common maintenance tasks

**Fill in missing emails.** Rows without an email are skipped (with a named warning) at seed time — currently 5 orgs (Unit Aikido, UKSU, Cerberus, Ganesha Pintar, Perisai Diri — not yet registered in Ditmawa) have everything except the email. To seed them: fill the `email` column for those rows in `lembaga-official.csv`, then

```
bun run db:seed-lembaga --dry-run   # confirm which rows will be added
bun run db:seed-lembaga                # adds the new ones, skips existing
```

Emails come from a human source — an updated sheet from the lead, or the org's own Instagram bio. There is no automated collector.

**Add one new lembaga by hand.** Append a row to `lembaga-official.csv` (minimum: `email`, `name`, `type`) and re-run `bun run db:seed-lembaga`. When new orgs arrive as part of a whole new spreadsheet, use the refresh pipeline below instead.

**Change an existing account.** Edit the row in `lembaga-official.csv` and re-run the seed — it updates any lembaga whose stored values disagree with the CSV. Always dry-run first: the CSV wins, so an update silently replaces whatever is in the database, including edits a lembaga made through the app.

```
bun run db:seed-lembaga --dry-run       # prints every field as "old -> new"
bun run db:seed-lembaga
bun run db:seed-lembaga --insert-only   # add new orgs, touch nothing existing
bun run db:seed-lembaga --official-count-only   # update only the official headcount
```

A blank CSV cell means "unknown", never "clear this" — an empty cell leaves a populated column alone, so blanking a field still has to be done in the database. Only `name`, `acronym`, `description`, `founding_date`, `ending_date`, `type`, `major`, `field` and `official_member_count` are ever written; a name change also updates `users.name`, which is what the logged-in sidebar shows. Dates compare on their **Jakarta calendar date**, so a value stored at WIB midnight is not mistaken for a different day.

**Remove an account.** The seed never deletes — do it in the database directly.

## Import from a Google Form (acronym / description)

Profile fields collected from lembaga through a Google Form (e.g. `acronym` /
nama singkatan, `description`) load through this same seed — **no xlsx step**. The
form's response sheet becomes a CSV the seed reads directly via `LEMBAGA_CSV`, so
you never have to touch the committed `lembaga-official.csv`.

1. In the responses Google Sheet: **File → Download → Comma-separated values (.csv)**.
2. Rename the columns so the headers match the seed's names: **`email`** (required —
   the join key) plus any of **`acronym`**, **`description`**. Columns the form does
   not collect can be left out entirely; a blank cell means "leave the stored value
   alone", never "clear it".
3. Load it, pointing `LEMBAGA_CSV` at your file (dry-run first — the CSV wins and
   overwrites app edits for any field it fills):

```
LEMBAGA_CSV=/path/to/form-responses.csv bun run db:seed-lembaga --dry-run   # review every old -> new
LEMBAGA_CSV=/path/to/form-responses.csv bun run db:seed-lembaga                # write for real
```

**`email` is the join key** — it must exactly match the email on the lembaga's
account, or the seed treats the row as a brand-new org (a duplicate account), not
an update. Pre-fill or validate the email question in the form.

**Logo is not imported this way.** A Google Form file upload lands in Drive as a URL
that will not render, and the logo lives on `users.image`, not a `lembaga` column.
Have each lembaga upload their logo through the in-app profile form instead.

## How this CSV was built (one-shot pipeline)

1. `scripts/fetch-lembaga.py` → `raw/lembaga-<date>.json` — kemahasiswaan.itb.ac.id registry (names, visi/misi; **no emails**)
2. `scripts/build-lembaga-csv.py` → baseline CSV — descriptions + inferred majors/fields (**no emails**)
3. `scripts/merge-lembaga-xlsx.cjs <xlsx>` → `raw/merge-report.csv` — matches the baseline against the official KM ITB database
4. `scripts/apply-merge.cjs <xlsx>` → patches the baseline (emails, founding dates, member counts, official prodi/rumpun) and appends the team-approved additions (16 new UKMs, 6 Cirebon komisariat, 2 BSO)
5. `bun run db:seed-lembaga [-- --dry-run]` — idempotent loader; inserts new accounts and updates changed ones. `LEMBAGA_CSV=<path>` env var points it at another file (e.g. a synthetic-email copy for testing)

**Next period's spreadsheet?** One command re-runs steps 2–4 deterministically:

```
bun run db:refresh-lembaga <path-to-new-xlsx>
```

Changed emails/dates/counts propagate on re-run. Orgs the sheet lists that we don't
have yet show up as `unmatched theirs` in the merge summary — add a one-line entry to
`ADDITIONS` in `scripts/apply-merge.cjs` (with a hand-written description) and re-run.

**Limitation — email is the join key:** rows are matched to existing accounts by
email, so a _changed_ email is not an update, it is a new account — seeding adds a
second one and orphans the old (along with anything the org filled in through the
app). Fix the email in the database first, then seed. Deletions are never
automatic: a disbanded org stays until removed by hand.

## Import mahasiswa (a new angkatan)

`bun run db:seed-mahasiswa` pre-provisions students so lembaga and panitia can find them
before their first login, and so their name and jurusan come from official data instead
of being guessed at login.

The CSV holds personal data (NIM, name), so **keep it outside the repo** and pass its path:

```
bun run db:seed-mahasiswa --file ~/maba26.csv --dry-run   # plan only
bun run db:seed-mahasiswa --file ~/maba26.csv
```

| column    | required | notes                                                                                                                                                                                     |
| --------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `nim`     | yes      | 8 digits; the NIM the student currently logs in with (TPB NIM, or the jurusan NIM for programs that start in a jurusan, e.g. IUP)                                                         |
| `name`    | yes      | `nama` is accepted too                                                                                                                                                                    |
| `email`   | no       | checked only: the account email is always `<nim>@mahasiswa.itb.ac.id`, which is what the Microsoft login matches on                                                                       |
| `prodi`   | no       | used only when the NIM's 3-digit code is not in `kode-program-studi.json`; otherwise differences are reported and the table's name is kept, so naming stays consistent with existing data |
| `faculty` | no       | ignored                                                                                                                                                                                   |

`angkatan` comes from NIM digits 4–5. The seed only adds: an existing email or NIM is
skipped and never changed, and everything is written in one transaction. Its output never
prints names, emails or NIMs, only line numbers and counts.

## Cautions

- **Order matters:** re-running `build-lembaga-csv.py` regenerates the baseline and **wipes emails** — step 2 is baseline-only, never run it after step 4.
- The xlsx stays gitignored because it holds officers' personal data; the CSV holds org-level accounts only.
- **Line endings:** all scripts read/write LF. Python's `csv` module defaults to CRLF, which csv-parse rejects mid-file (it locks the record delimiter on first sight) — `build-lembaga-csv.py` now passes `lineterminator="\n"` and `apply-merge.cjs` splits on `\r?\n` defensively.
- Remaining gaps (tracked locally, not committed): 5 rows without email (seed skips them with a named warning), the 24 added orgs flagged `needs_review`, and one auto-corrected email typo (Pramuka — verify before production).
