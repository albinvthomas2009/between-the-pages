# Between the Pages · Catalogue expansion

24 December 2026 · India · Existing React, Vite and Supabase project

**12 works open in the reading room, with 12 EPUBs and 12 PDFs.** Select Library → Availability → READ NOW to see them. The six original books and their files remain unchanged. Six new books have independent library editions. All other records lead to their source for access decisions.

## Coverage and verification

| Source | Discoverable in this release | Tested access |
| --- | --- | --- |
| Original library | 6 works, 12 editions | Both formats rendered for all six |
| Project Gutenberg | 78,145 unique ebook IDs with recognised text formats, including 76,772 summaries | Official RDF import and local search. Four new library texts plus the original six use Gutenberg transcriptions. Other formats open the official landing page. |
| Standard Ebooks | 23 distinct provider links, comprising 15 public new releases and 8 references attached to library books | Public Atom import and search. Two new library texts use Standard Ebooks chapters. The full subscriber catalogue is outside this release. |
| Open Library | Live queries with incremental loading. No fixed total claimed | Search, metadata and edition links. Borrowing, eligibility and previews remain on the provider site. |

These counts overlap. A work can have several provider records, and a format listed on a provider’s page does not count as an in-app edition. Live Open Library responses before filtering included 381 title matches for *The Time Machine*, 2,337 author matches for Jane Austen, one ISBN match for 9780141439518, 86,967 subject matches for science fiction and 2,388 all-field matches for pride and prejudice. These are provider totals at test time. Only the first page of each query was checked live.

### New reading-room editions

| Work and source | Original English text | Author and year of death | Edition IDs before extension |
| --- | --- | --- | --- |
| [The Time Machine](https://standardebooks.org/ebooks/h-g-wells/the-time-machine) | 1895 | H. G. Wells, 1946 | se35 |
| [The War of the Worlds](https://standardebooks.org/ebooks/h-g-wells/the-war-of-the-worlds) | 1898 | H. G. Wells, 1946 | se36 |
| [The Strange Case of Dr. Jekyll and Mr. Hyde](https://www.gutenberg.org/ebooks/43) | 1886 | Robert Louis Stevenson, 1894 | pg43 |
| [The Picture of Dorian Gray](https://www.gutenberg.org/ebooks/174) | 1891 book edition | Oscar Wilde, 1900 | pg174 |
| [Treasure Island](https://www.gutenberg.org/ebooks/120) | 1883 | Robert Louis Stevenson, 1894 | pg120 |
| [Adventures of Huckleberry Finn](https://www.gutenberg.org/ebooks/76) | 1884 | Mark Twain, 1910 | pg76 |

The original *Pride and Prejudice*, *Jane Eyre*, *Alice’s Adventures in Wonderland*, *Little Women*, *Frankenstein* and *The Adventures of Sherlock Holmes* retain their identifiers, covers and progress links. See README.md for their individual source records.

## What changed

The previous room and data helpers derived the book from a local filename and the six records in books.json. An unrecognised ID could fall back to the first book. The reader, room, Home, shelf, private marks, message references, activity and book details now share a registry of approved edition IDs. Search can display records outside that registry. Only registered works can be saved to the database-backed shelf, shared for joint reading or opened in the room.

Search waits 380 ms after input. Choose title, author, ISBN, subject or genre, then narrow by provider, language, format and availability. The library presents up to 24 more results at a time, with loading placeholders, empty states and retry controls. Detail views show descriptions or a fallback, cover artwork or a title cover, source, language, format, edition identifiers when known and access conditions. Exact IDs and normalised title/author pairs group results. Distinct formats and provider editions remain separate. Variant spellings, incomplete metadata and differing subtitles can still produce separate entries.

The original welcome, two-reader permissions, theme, navigation, authentication, chat and voice code remain in place. Home retains its starter selection. Reading progress, bookmarks and sharing continue to use the same edition identifiers, EPUB locations and PDF page data.

## Rights and access rules

| Status | What the user can do |
| --- | --- |
| READ_NOW | Open a reviewed same-origin library file in EPUB.js or PDF.js. |
| BORROW | Check borrowing at the provider. Availability and sign-in depend on the account and region. |
| PREVIEW | Follow an explicitly indicated preview to the provider. Tested with a fixture only. No live preview-only Open Library record was confirmed. |
| EXTERNAL | Inspect the provider’s authorised reading or download options. |
| UNAVAILABLE | View the bibliographic record only. Includes unknown and print-disabled-only access in this app. |

The review covers the lifetime-published English literary texts under [India’s Copyright Act, section 22](https://copyright.gov.in/Copyright_Act_1957/chapter_v.html). The ordinary term runs for 60 years from the beginning of the year after the author’s death. The latest of the four new authors died in 1946. The review applies to these independent text editions in India. Recheck any new territory, translation, introduction, adaptation, artwork or other contribution separately.

The new editions use public-domain transcriptions or Standard Ebooks chapters with CC0 editorial contributions. Narrative text was reflowed and typeset, with emphasis normalised and most preliminary material, external illustrations and editorial notes omitted. These are independent editions. No provider-branded file is mirrored. See the [Gutenberg permissions](https://www.gutenberg.org/policy/permission.html), [linking policy](https://www.gutenberg.org/policy/linking.html) and the Standard Ebooks source pages above.

Each edition tracks territory, access action, download, storage and redistribution separately. Unverified permissions do not grant a local copy. The bulk import accepts textual records marked public domain in the US for discovery only. This US designation does not establish rights in India. Third-party rights, lending and account controls remain with the provider. Covers from Open Library are requested by ID. Search terms and filters may reach Open Library. No reader credentials or private messages are sent to the catalogue providers.

The resolver rejects unknown IDs, external references, format mismatches, non-approved paths, redirects, non-success responses and invalid file signatures. New files also require a matching SHA-256 digest. Original files retain their existing paths and receive signature checks. To add another readable book, review all source contributions and territorial rights, prepare approved files, add the metadata, chapter list and file hashes to the registry input, insert matching database rows and update the expected test counts. Refreshing discovery metadata never grants reader access.

## Caching and operations

- Open Library uses its [Search API](https://openlibrary.org/dev/docs/api/search), work descriptions and cover service. The app asks for the best matching edition per work, 12 works per page. It labels an unspecified format as Provider edition. Requests share a queue per tab with a 1.2-second interval, HTTP 429 backoff, deduplication and a one-hour memory and session cache. See the [API guidelines](https://openlibrary.org/developers/api). The two-reader client has no shared server rate limiter.
- The [Gutenberg offline catalogue](https://www.gutenberg.org/ebooks/offline_catalogs.html) becomes a 5.4 MB compressed search index. A browser worker decompresses and searches it. Descriptions load by ID range from 79 compressed files. Use a modern browser with DecompressionStream and HTTPS. Serve the .bin files as raw static bytes without marking the stored gzip layer as HTTP Content-Encoding.
- The [Standard Ebooks public new-releases feed](https://standardebooks.org/feeds) supplies records with EPUB links. The app directs readers to the official edition pages. Restricted feeds are excluded.
- Refresh the two snapshots from the project root with Python 3 using `python3 scripts/catalog.py`. Use `--only pg` or `--only se` for one provider, or pass local downloads with `--rdf` and `--atom`. Run tests, review changes and rebuild before deployment. The snapshots stay available during provider outages and do not refresh automatically. No additional provider API keys, npm packages, database cache tables or background jobs are required.

## Supabase and release steps

**Existing installation** — Apply only `supabase/expand.sql` after the original catalog.sql and before rolling out the updated production client. It inserts six works, twelve editions and six source references in a transaction using conflict-safe inserts. It leaves all tables, policies and existing records in place. External discovery records stay out of private user tables.

**Fresh installation** — Follow README.md in order for schema.sql, catalog.sql, expand.sql and the two account IDs in readers.sql. No new environment variables were introduced. Production retains `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. Never include a service-role key. Run `npm ci`, `npm test` and `npm run build` with Node 22.18+ or 24. For the GitHub Pages version, serve dist at /between-the-pages/ as described in README.md. The private demonstration uses the existing browser-local preview mode. It does not connect two devices or update a hosted database.

## Verification record

| Check | Result |
| --- | --- |
| Original suite before changes | 7 passed |
| Updated npm test | 16 passed, 0 failed. Includes access classification, filters, deduplication, retry, caching, resolver denial, file integrity and packaged chapters. |
| Production build and whitespace check | npm run build and git diff --check passed |
| Real reader components | 24 of 24 opening locations rendered in the browser via /tests/readers.html under the Vite development server. This checks initial rendering, not every page. |
| Desktop and mobile-width preview | Tested browsing, searches and detail views. At 390 × 844 the restricted Penguin ISBN offered a record link only. |
| Reading continuity | In local preview, reopened a bookmark in The Time Machine, verified Home resume and shared a selection and location in chat. |
| Database | PGlite with Auth, Storage and Realtime stand-ins applied the migration twice, preserved prior progress and tested two-member and outsider access. |
| External sources | Live Open Library queries and real Gutenberg and Standard Ebooks imports succeeded. No loan was taken out. |

**Still to verify with real accounts** — The hosted Supabase migration was not executed. Test email codes, simultaneous two-device reading, Realtime chat, permission isolation and voice recording, upload and playback on the target devices. The mobile check used a browser viewport. Physical phones and microphone hardware were unavailable.

## File inventory

- Modified `README.md`, `tsconfig.json`, `src/collection.tsx`, `src/data.ts`, `src/main.tsx`, `src/reader.tsx`, `src/room.tsx`, `src/ui.tsx` and `tests/access.test.mjs`.
- Added `src/catalog/` with Discovery.tsx, approved.json, catalog.css, catalog.worker.ts, model.ts, openlibrary.ts, providers.ts, registry.ts and releases.json.
- Added `scripts/catalog.py`, `public/catalog/counts.json`, `public/catalog/gutenberg.bin` and `public/catalog/summary-0.bin` through `summary-78.bin`.
- Added `public/editions/` with an EPUB and PDF for each of the six IDs above plus cover0.webp through cover5.webp.
- Added `supabase/expand.sql`, `tests/catalog.test.mjs`, `tests/readers.html`, `tests/readers.tsx` and `Catalogue-report.md`.
- No tracked files removed. The original `src/books.json` and `public/books/` remain unchanged.
