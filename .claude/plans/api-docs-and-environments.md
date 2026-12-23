# Plan: Refresh API documentation from staging Swagger + confirm stg/prod build environments

## Where things stand (checked 2026-12-23)
- `app/build.gradle.kts` already has flavors `stg` (BASE_URL `https://staging.akclinics.com/api/v1/`) and `prod` (BASE_URL `""`); `NetworkModule.requireBaseUrl()` fails fast on a blank URL.
- `.claude/backend/CRM_API_v1.md` documents 12 endpoints from the 2026-12-15 snapshot.
- Live Swagger (`https://staging.akclinics.com/docs?api-docs.json`) now has 19: new `GET/PUT /agent/status`, `POST /agent/heartbeat`, `GET /user-breaks/reasons`, `GET /user-breaks/current`, `POST /user-breaks/start`, `POST /user-breaks/end`. None removed.

## Part A — API documentation
1. Save the live JSON as `.claude/backend/swagger/crm-api-v1.stg.2026-12-23.json` (keep the 2026-12-15 one for history).
2. Diff schemas too (not just paths): request bodies, response DTOs, enums, security scopes, permission names.
3. Update `CRM_API_v1.md`: header snapshot date, §3 count 12 → 19, add §3.4 Agent Presence and §3.5 User Breaks with verbatim paths, fields, enums, permissions and example envelopes.
4. Update §4 Gap Register: move the agent-status / heartbeat / break items from PENDING to AVAILABLE, and record any field gaps against `README_Backend.md`.
5. Add `.claude/scripts/swagger-diff.mjs` (Node, no deps): fetch the live JSON, diff paths + schemas against the newest snapshot, print a report. Use it at the start of each API Pass, as CLAUDE.md asks.
6. Note in `harness.md` which Pass will use the new endpoints (presence FSM / breaks). This plan doesn't add any Kotlin for them.

## Part B — Build environments (stg / prod)
7. Keep `stg` as is: `BASE_URL = https://staging.akclinics.com/api/v1/`, suffix `.stg`, label "AK Dialer STG".
8. Keep `prod` with `BASE_URL = ""` and `WS_URL = ""` until a URL is provided (gap G-01).
9. Add `SWAGGER_URL` as a BuildConfig field (stg: the staging docs URL, prod: `""`) for debug tooling only.
10. Make sure `assembleProdDebug` still compiles, and that only the network graph fails at runtime with the G-01 message.
11. Add a unit test that the stg BuildConfig values are non-blank and end with `/api/v1/`.
12. Update `CRM_API_v1.md` §1 and the README environment section so the two flavors are described the same way.

## Verification
13. `.\gradlew.bat assembleStgDebug assembleProdDebug testStgDebugUnitTest` passes.
14. Running `node .claude/scripts/swagger-diff.mjs` reports no differences against the new snapshot.
15. Stage a hand-written dev doc under `.claude/development/0/backend-contract/` with the commit, as the dev-changelog-docs hook requires.

## Placement
16. Once you approve, copy this plan to `.claude/plans/api-docs-and-environments.md` in the repo.

## Open questions
- Should the prod WebSocket URL also stay empty? (assumed yes)
- Commit on `phase-0` or on a new branch `spec/swagger-2026-12-23`?
