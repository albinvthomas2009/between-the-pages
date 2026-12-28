# between the pages.

A private reading room for two. The production reader supports 37 works in 49 editions (37 EPUB and 12 PDF). Local preview has 12 bundled works.

## GitHub Pages

[Open the library](https://albinvthomas2009.github.io/between-the-pages/) · [Deployment history](https://github.com/albinvthomas2009/between-the-pages/actions/workflows/pages.yml)

The public website serves a sign-in screen. Without Supabase configuration it shows a locked notice. Private reading data requires one of two pre-provisioned accounts. Repository source, illustrations, welcome text, catalogue metadata and the original 24 preview files are public. The Pages build excludes all book binaries. In production the app checks active edition_delivery rows and uses the signed-in session to fetch private btp-books objects. It verifies the exact key, format, byte count and SHA-256 before rendering. There is no static fallback. Other trusted projects on the same github.io origin can share browser storage, so consider a dedicated domain for stronger isolation.

- Use Node 24. Run `npm ci`, `npm test`, `npm run build` and `node scripts/check-pages.mjs`. Run `npm run preview` and visit the printed URL with the `/between-the-pages/` path to serve the production build locally.
- In the repository, set **Settings → Pages → Build and deployment → Source** to **GitHub Actions**. Allow the official GitHub actions used by .github/workflows/pages.yml. The build job reads the repository. Only the deploy job can write Pages and request a deployment ID token.
- Use **Settings → Secrets and variables → Actions → Secrets → New repository secret** to set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. Copy the HTTPS project URL and the sb_publishable_ key from Supabase. Both values become visible to the browser. Row-level policies enforce access. Never use a privileged credential. Missing values block the Actions build. An unconfigured local production build stays locked. Invalid or partial settings fail the build.
- Each push to main tests, builds and publishes dist, then checks the deployed HTML, assets, catalogue and confirms sample static edition URLs return 404. Changing secrets alone does not trigger a build. Use **Actions → Publish library → Run workflow → main** after saving them.
- The existing React tabs use fragment navigation. Direct links include [Library](https://albinvthomas2009.github.io/between-the-pages/#/library), [Our Shelf](https://albinvthomas2009.github.io/between-the-pages/#/our-shelf) and [Reading Room](https://albinvthomas2009.github.io/between-the-pages/#/reading-room). The browser requests the same index on refresh. Use the hash links, since bare subpaths have no server-side fallback.

## Try it on one computer

Use Node.js 22.18+ or 24 with npm. Open a terminal in the folder containing package.json and run

```sh
npm ci
npm run dev
```

Open the local URL Vite prints. After entering the library as Dhwani, open the same URL in a second tab and select Settings → Switch preview reader there. The second name is editable. Try selecting a passage, then open the shared message in the other tab. The first reader picks Together, then the second taps Join. Each can follow or turn pages independently. Selecting Independently leaves the shared edition without clearing chat. Settings lets Dhwani revisit the welcome.

Preview uses a single origin’s IndexedDB and BroadcastChannel. It is a local demonstration with switchable profiles and no authentication. It does not connect different browsers or devices. Avoid sensitive content here. Clearing site data deletes the local preview. The preview does not upload messages into production.

## Existing production project

The configured project is emxueadnatxjtpnliaxb. An application release requires no SQL, account creation, uploads or changes to access policies. Preserve the existing membership, edition_delivery and private Storage configuration. The historical setup below covers only the original schema. It cannot reproduce the private catalogue by itself. Never rerun bootstrap SQL against production.

## Original setup for a separate test project

Use a separate checkout with its own project pin for testing against another backend.

1. Create a fresh Supabase project. In Auth, disable new sign-ups, anonymous sign-ins and unneeded providers. Keep email enabled. Set the Magic Link email template to send a one-time code using `{{ .Token }}`, for example “Your reading room code is {{ .Token }}.” Configure production SMTP with a verified sender so both addresses can receive email. Set the Auth Site URL to https://albinvthomas2009.github.io/between-the-pages/ and allow that exact URL in the redirect list.
2. In Auth → Users, create the two accounts with confirmed, verified addresses using the admin dashboard. If it asks for passwords, generate different long random ones. Readers use codes to sign in. Record the two **user UUIDs**. Never put a password, database URL, JWT signing secret, service role or secret key in the frontend.
3. In the SQL editor, run **supabase/schema.sql** once on the fresh project, followed by **supabase/catalog.sql** and **supabase/expand.sql**. The schema creates the tables, voice bucket and policies. For an existing installation with the original catalogue, run only **supabase/expand.sql**. Verify the publication named supabase_realtime contains messages, private_spaces, reading_sessions, profiles and shelf. Enable Realtime, and disable public channel access. The app subscribes to a private channel named library.
4. For a fresh installation, paste **supabase/readers.sql** into the SQL editor and replace DHWANI_UUID and SECOND_READER_UUID with the correct Auth user IDs. Keep the surrounding quotes. Change Reader to the second person’s chosen display name if desired. Run the edited SQL once in the dashboard. Keep the personal copy off Git. Seat one gets the welcome. Seat two starts on Home.
5. For local production testing only, create an ignored .env.local file and set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY from your Supabase project. Use the public sb_publishable_ key only. To test the configured build on localhost run

```sh
npm test
npm run build
npm run preview
```

The production build stays locked when configuration is missing. The command named npm run preview serves the last built files, so run npm run build first. The development command and build:preview explicitly select local demonstration mode.

6. Set both GitHub Actions secrets as described above and trigger a fresh deployment. Keep all SQL templates unchanged in Git. The preview build is for local testing only. GitHub Pages does not apply the optional Cloudflare _headers file.
7. Open the Pages URL on both devices. Each reader enters their own invited email address and then the code sent to that inbox. Seat one sees Dhwani’s welcome on first sign-in. The app has no registration path. Attempts to request a code use shouldCreateUser=false. Membership is provisioned by the SQL administrator only. The production application and private data require both authentication and membership. The shell, illustrations, fonts and public metadata ship with the website. For a private network perimeter around these assets, restrict the host to the same two addresses as well.

## Verify before inviting anyone to use it

- Confirm a third Auth account cannot see profiles, messages, progress or voice objects. Revoke access by disabling a user in Auth, revoking sessions and removing the membership and dependent rows in an administrator-controlled migration if needed. Do not reassign an existing account.
- On both devices try different books, select Together on one and Join on the other, then turn pages with Follow friend off and on. Verify chat survives changes. Confirm the second reader cannot see the first reader’s private marks. Try a selection in both formats and click the quotation to reopen it.
- On HTTPS, grant microphone permission, record a short note, stop, send and play it on the other device. Test the actual phone and desktop browsers. MediaRecorder selects a supported native audio format and playback depends on the receiving browser’s codecs. Recordings stop after 180 seconds. Uploads are limited to 10 MiB. Voice notes use authenticated downloads from the private voice bucket. No call feature or third-party audio service is used.
- Switch off sharing in Settings. Your friend should lose the published activity while the private progress remains resumable. Online status uses a 20-second heartbeat and expires after about a minute. A lost realtime connection may delay updates until the next refresh. A separate chat per title is deliberately avoided.

## Implementation and limits

React and TypeScript with Vite and custom CSS. src/data.ts separates the local and Supabase transports. src/room.tsx holds edition and follow state. src/reader.tsx renders EPUB.js and PDF.js with selectable text. src/chat.tsx handles text, replies, quotes, recording and playback. EPUB bookmarks and passages use CFIs. EPUB percentages approximate progress across chapters. PDF progress uses pages and selected passages include normalised rectangles. Font changes apply to reflowable EPUBs. Fixed-layout PDFs use zoom. The shelf’s Together list is shared. Favourites, saved books, history, highlights and bookmarks are personal. In-app notifications do not require push permissions. The two members can see each other’s profile preferences. Conversations and voice notes are access-controlled, not end-to-end encrypted.

The tests cover packaged books, catalogue providers, deduplication, edition permissions, cache behaviour and database policies. PGlite executes the SQL against local stand-ins for Supabase Auth, Storage and Realtime. This does not test the hosted mail service, websocket delivery or actual microphone hardware. Test those after setup. Keep the Data API response cap at 500 rows or higher. The original IDs are unchanged. Search only lists editions that open in the reader.

[Catalogue-report.md](Catalogue-report.md) describes the earlier discovery system. The current reader uses book-manifest.json, src/books.json, src/catalog/approved.json and pilot/catalogue.json.

## Texts and other editions

The library contains original English narrative texts, with chapter formatting, emphasis normalisation, and most front matter and illustrations omitted. They are not facsimiles. The table lists the source transcriptions and the authors’ death years.

| Work | Author | Death | Source |
| --- | --- | --- | --- |
| Pride and Prejudice | Jane Austen | 1817 | [1342](https://www.gutenberg.org/ebooks/1342) |
| Jane Eyre | Charlotte Brontë | 1855 | [1260](https://www.gutenberg.org/ebooks/1260) |
| Alice’s Adventures in Wonderland | Lewis Carroll | 1898 | [11](https://www.gutenberg.org/ebooks/11) |
| Little Women | Louisa May Alcott | 1888 | [514](https://www.gutenberg.org/ebooks/514) |
| Frankenstein | Mary Shelley | 1851 | [84](https://www.gutenberg.org/ebooks/84) |
| The Adventures of Sherlock Holmes | Arthur Conan Doyle | 1930 | [1661](https://www.gutenberg.org/ebooks/1661) |

These lifetime-published works predate the end of the ordinary term under [India’s Copyright Act, section 22](https://copyright.gov.in/Copyright_Act_1957/chapter_v.html). See [Project Gutenberg’s permissions](https://www.gutenberg.org/policy/permission). Check local law before deploying elsewhere or adding editions, translations or illustrations. The independent library editions omit provider branding. See the catalogue entries for edition-specific source information and rights notices. The application provides in-app reading only.

Book covers and the room illustration were made for this project. Fonts are self-hosted. License notices are in public/licenses.
