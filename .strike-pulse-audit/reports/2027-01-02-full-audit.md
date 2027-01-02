# Strike Pulse repository audit — 2027-01-02

## Scope and baseline
- Repository: `yashjotani007/strike-pulse-relay`
- Main commit inspected: `4350bc7d9db66388014a7a252308ddd5159d010f`
- Recursive Git tree: 110 entries, 91 blobs, 19 tree entries.
- Main tree has no `.strike-pulse-audit/` directory at this commit.
- This report records verified findings and explicit coverage gaps; it is not a claim that every blob was semantically reviewed.

## Proven pagination regression and correction
PR #82 added offset pagination to `option-history-v2/relay/option-history-v2-store.js`. Its initial SQL interpolated numeric positions into the SQL text while also passing the corresponding values in the PostgreSQL parameter array. That produced the reported class of error: the bind message supplied more parameters than the prepared statement referenced.

Main commit `4350bc7d9db66388014a7a252308ddd5159d010f` changed the query to PostgreSQL placeholders:
`LIMIT $${params.length - 1} OFFSET $${params.length}`.
Render reports that commit's deployment as live (deploy `dep-dcs06du7bikc73f6fi5g`, completed 2027-01-01 19:49:36 UTC).

The existing mocked store test still asserted the old literal SQL `LIMIT 4 OFFSET 5`. That assertion is incompatible with the deployed placeholder query. This PR updates it to expect `LIMIT $4 OFFSET $5`, adds a focused audit test under this directory, and adds that test to the existing Option History CI workflow. No runtime file is changed.

## Option History UI branch
- PR #49 is open, non-draft, and not mergeable.
- Its head `feature/option-history-ui` is 56 commits ahead and 14 behind current main.
- Render static site `strike-pulse-option-history` is configured to deploy that feature branch; latest observed deploy `dep-dcs04lmk1f9s73bnc15g` is live at commit `29e8d9779a255101b344477c0e4ad306dda4ddcc`.
- The deployed branch's `option-history-ui/app.js` contains `const number=v=>{const n=Number(v);return Number.isFinite(n)?n:null};`, which converts JSON `null` to zero. This is a proven frontend data-integrity defect.
- PR #58 proposes the null/empty guard and has a successful GitHub Actions run (run `51235843756`: `node --check option-history-ui/app.js` and the focused test both passed). PR #58 targets `feature/option-history-ui`, but its head is 3 commits ahead and 4 behind that base. It remains unmerged. No static-site deployment or rollback was performed in this audit.

## Server option-chain integrity
- PR #81 proposes null-aware OI aggregation and Max Pain handling in `server-original.js`.
- Its focused regression run `52893556835` passed: active-server syntax and nullable OI/Max Pain tests.
- PR #81 remains draft, 7 commits ahead and 2 behind current main. The fix is not deployed.

## Collector and production database
- Render relay is a Free web service on main. Latest observed deploy is live at commit `4350bc7d9db66388014a7a252308ddd5159d010f`.
- Startup logs on 2027-01-01 19:49:31 UTC show the Option History collector enabled; at 19:50:16 UTC the NSE F&O universe refreshed to 230 symbols (5 indices + 225 equity-option underlyings; `missingMasters: []`).
- Read-only PostgreSQL query: 31,378 rows, 39 symbols, zero null observation timestamps; latest observation `2026-12-29T05:53:34.543Z`, oldest `2026-12-14T06:13:13.264Z`.
- A collector-log query for 2027-01-01 03:00–11:00 UTC returned no matching collector/snapshot messages. This is evidence of missing observed collection activity, not proof of an NSE outage.
- NSE's 2027 F&O holiday circular (22 Dec 2026) does not list 1 Jan as a holiday. NDTV Profit reported 1 Jan 2027 was a normal NSE/BSE trading day. Therefore 30 Dec, 31 Dec and 1 Jan are not explained by the listed exchange holidays.
- The collector is an in-process timer inside the Free web service. Render documents that Free web services spin down after 15 minutes without inbound traffic. This is a plausible operational cause for missed collection, but the queried evidence does not establish that the service was idle during each session.

## Workflow and dependency findings
- Seven workflow files are present in the recursive tree.
- The inspected `fix-nse-session.yml` has `contents: write` and executes `git add -A`; this broad staging command warrants workflow hardening review.
- Current main has no repository-level test script and no committed lockfile; Render uses `yarn install` while GitHub Actions uses `npm install`.
- Current main's latest push workflows: GitHub Pages and Fix NSE session succeeded; welcome and WebSocket installer runs failed. Their job-list endpoints returned no jobs, so exact failing steps are unknown.

## Database expiry
Render metadata reports Free PostgreSQL expiry at `2027-01-13T05:34:52.845602Z` (13 Jan 2027, 11:04:52 IST). Preserve/export data before that deadline. No export, migration, upgrade, or production write was performed.

## Safety
- This PR changes one existing test assertion, adds one audit-only test and extends one CI workflow.
- No runtime code, production data, secrets, environment variables, or Render configuration is changed.
- No merge or deployment is authorized by this audit PR.
- Rollback drill not performed.

## Coverage gaps
The recursive tree inventory is complete. The attempt to fetch all 91 Git blobs in one batch exceeded the connector's maximum tool-call limit. Full content-level review of every blob, all-file syntax execution, PHP lint, YAML schema validation, CSS parsing, browser rendering, complete API/frontend contract reconciliation, full dependency vulnerability scan, and deployment rollback verification remain incomplete.

## Derivatives session boundary
Current main collector `marketIsOpen()` stops at 15:30 IST. NSE's current Market Timings page states that equity derivatives regular trading normally runs until 15:45 IST; expiring index derivatives cease at 15:30 IST on expiry days, while stock derivatives and non-expiring index derivatives continue to 15:45 IST. This confirms a current collector coverage defect for eligible contracts during 15:30–15:45. PR #59 already proposes a 15:45 collector window and preserves unavailable results for expiring index contracts; it remains draft/unmerged because its security gate reported 3 high and 6 moderate production-tree vulnerabilities and the branch is not current with main. Do not merge until the latest branch is rebased, tests rerun and dependency risk is resolved.
