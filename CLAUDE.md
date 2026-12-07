# ARIHU Tabulation Solutions

Real-time pageant judging and tabulation. Judges score on phones, organizers run the event from
an admin console, and results go to a projector and a public results page.

**Before modifying a feature, endpoint, data model, auth, ranking or deployment config, run
`/project-knowledge`.** It covers how to use the Graphify graph (`graphify-out/`), verify it
against the code, and trace a change through every layer.

## Layout

- `backend/`: Go 1.24 (module `pageant-tabulation`), gorilla/mux, the MongoDB driver, and
  gofpdf for PDFs. Organized as CQRS.
  - `cmd/api/main.go`: environment variables and startup only.
  - `internal/server/server.go`: every route and its middleware.
  - `internal/handlers` (HTTP), `cqrs/commands` (writes and validation), `cqrs/queries` (reads,
    rankings), `domain/models`, `middleware` (auth, JWT, rate limits, audit), `services` (audit,
    backup, email), `database` (connection, indexes), `testdb` (a throwaway database for tests).
- `frontend/`: React 19, Vite 5, React Router 7, axios, recharts, lucide-react. No UI framework.
  - Routes in `src/App.js`: `/admin/:section`, `/judge`, `/projector`, `/results`.
  - `src/services/api.js` holds every API call.
  - `src/components/`: `admin/` (console sections, lazy-loaded from `src/pages/AdminPage.js`;
    sidebar in `admin/nav.js`), `ui/` (shared primitives), `judge/`, `public/`.
  - `src/styles/tokens.css` and `theme-soft.css`: admin themes (light, soft, dark) through
    `data-admin-theme`.
  - `tests/visual/`: Playwright screenshot tests with a mocked API (`fixtures.js`).
- `marketing/video-ads/` and `marketing/video-ads-vertical/`: HyperFrames promo videos. They are
  separate projects with their own `CLAUDE.md`, not part of the app. `frontend/marketing/video-ad/`
  is an older Playwright-rendered ad.
- `graphify-out/`: the generated, untracked Graphify knowledge graph.

## Run

- `./start_local.sh` starts MongoDB (`data/db`), builds and runs the API on :8081, and starts
  the web app on :3000, reachable on the LAN. It creates `.admin-key` on first run.
- `HTTPS=1 ./start_local.sh` serves the web app over HTTPS with a self-made certificate in `.certs/`
  (git-ignored; made again when the computer's address changes). Phones accept the warning once;
  in return they get the secure features (screen wake lock, service worker).
- `./stop_all.sh` stops all three.
- `./clear_db.sh` clears event data (new event by default; `--scores`, `--all`, `--dry-run`) after saving a
  backup in `backups/` that Backup & restore accepts. It asks you to type the database name first.
- Docker: `docker-compose.yml` and `docker-compose.prod.yml` need `ADMIN_KEY` in a `.env` file.
  The API listens on 127.0.0.1:8080 behind nginx on :80.
- API environment variables: `MONGO_URI`, `DB_NAME` (default `pageant_tabulation`), `PORT`,
  `ADMIN_KEY`, `ALLOWED_ORIGINS`, `TRUST_PROXY`, `BACKUP_DIR`.

## Checks

- Backend, in `backend/`: `go vet ./... && go test ./... -count=1`. The end-to-end tests in
  `internal/server` need MongoDB at `MONGO_URI`; without it they are skipped, not passed.
- Frontend, in `frontend/`: `npm run build` and `npm run test:visual` (Playwright starts its own
  Vite on :5180 with a mocked API). Run `npm run test:visual:update` only after confirming that a
  screenshot difference is intended.
- `npm run test:behavior` runs only the behaviour tests (`judge.spec.js`, `admin-contests.spec.js`),
  which don't compare pixels; CI runs these.
- There is no linter beyond `go vet`, and no frontend unit-test script. `App.test.js` is an
  unused leftover from Create React App.
- CI (`.github/workflows/ci.yml`) runs `go vet`, `go test` (with MongoDB), `npm ci`,
  `npm run build` and `npm run test:behavior`. The screenshot tests stay a local check.

## Rules that are easy to break

- **Auth.** Admin routes (`/api/admin/*`) need a token from `POST /api/admin/login`, signed with
  `ADMIN_KEY` and valid for 15 minutes; the frontend renews it. Judge routes (`/api/judge/*`)
  read the key from the `X-Access-Key` header. Never put keys in URLs. The one exception is the
  judge QR link, `/judge#key=…`: a fragment is never sent to the server, and the page strips it at
  once. Failed sign-ins are limited per device.
- **Audit.** The `AdminAudit` middleware records every successful admin write. Keep secrets out
  of what it stores.
- **Scores.** Only the judge who gave a score can change it. Locked, completed and upcoming rounds
  refuse scores, and judges score only the rounds they are assigned to. A round with a `division`
  is a separate contest (singing, dance): only that division is scored in it and its entrants
  are kept out of every other round. A contestant with `round_ids` is in those rounds only. Both
  rules live in `Round.Accepts`, applied to scores and the judge's list; the frontend mirrors it in
  `frontend/src/utils/roundAccess.js` (judge screen and the contestant form), so change both together. Commands return typed
  errors (`cqrs/commands/errors.go`) that `handlers/errors.go` maps to 400, 403 or 409.
- **Updates.** `PUT` on rounds and contestants changes only the JSON fields the client sent
  (`handlers/body.go`, `onlySent`), so an older page can't wipe newer fields. Send `[]` to clear a list.
- **Divisions.** Rounds and contestants refer to a division by name. Saving the active branding
  renames them along with a renamed division (same id) and refuses to remove a division that
  contestants or rounds still use (`branding_commands.go`). Rounds limited to it can be opened to
  every division with `PUT /api/admin/branding/{id}?release_rounds=1` (the console asks first);
  contestants are never moved for you.
- **Results.** Reports join scores to contestants, criteria and rounds, so deleting a record that
  has scores is refused (`commands/integrity.go`). All ranking, including tie-break rules,
  happens in `cqrs/queries/ranking.go`; don't re-rank in the frontend.
- **PDF logos.** PDFs can print only PNG, JPEG and GIF. Branding has a separate `report_logo`
  (uploaded, validated on save, kept out of `GET /api/branding/active`); reports use it, else the
  event logo, and skip any logo they can't print (`handlers/pdf_logo.go`).
- **Public screens.** The projector and `/results` use only `GET /api/public/results`, which
  applies the projector state (live, hidden or reveal). Never point them at admin endpoints.
- **Live updates.** Live updates use SSE at `/api/sse/stream`. Event names in
  `handlers/sse_handler.go` must match the listeners in `frontend/src`.
- **Admin UI.** Build with `components/ui` and the design tokens rather than hard-coded colours,
  and check the light, soft and dark themes.

## Safety

- Never print or commit `.admin-key`, tokens or `.env` files.
- `data/db` (database `pageant_tabulation`) holds real event data, and `backups/` holds safety
  copies. Tests use throwaway `pageant_test_*` databases; use a separate `DB_NAME` for manual
  experiments.
- Ask before:
  - deleting data or files, or dropping databases,
  - calling the reset or restore endpoints,
  - running `git reset`, `git clean` or a force-push,
  - changing schemas or indexes on existing data,
  - deploying or pushing,
  - large refactors.
- Report checks as they actually ran, including anything skipped or not run.

## Docs

- The older root docs (`QUICKSTART.md`, `TESTING_GUIDE.md`, `IMPLEMENTATION_SUMMARY.md`,
  `ALL_PHASES_COMPLETE.md` and others from Feb–May 2026) are partly outdated. For example, they
  still give the old default admin key. When code and docs disagree, trust the code and say so.
- Update this file when commands, layout, auth or deployment change.
