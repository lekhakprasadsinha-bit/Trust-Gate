<!-- Built with Antigravity IDE -->

# TrustGate architecture

## Components and trust boundaries

```mermaid
flowchart TD
  Dashboard[React dashboard] --> Core[TypeScript core]
  CLI[Offline CLI] --> Core
  Dashboard --> API[Hono API]
  API --> Core
  API --> Registry[npm registry]
  API --> Review[Optional external review]
```

Vite builds the React application into `dist/web`. The Node service hosts those assets and the API. No database is required. `src/core` contains the diff parser, path classifiers, seven detectors, catalog data and deterministic scorer. `src/web` owns editor state, sample selection, report rendering and Markdown export. `src/server` provides routes, validation, request limits, registry and review clients. `src/cli` runs the core offline against a file or standard input.

## Online analysis

```mermaid
flowchart TD
  Diff[Submitted diff] --> Limits[Request limits and schema]
  Limits --> Parser[Parse files and collect imports]
  Parser --> Cache{Registry context available?}
  Cache -->|Cached or fetched| Engine[Run detectors]
  Cache -->|Offline or lookup failed| Engine
  Engine --> Response[Rule result]
  Response -->|Full mode and key| Advisory[Redact selected context and request review]
  Advisory --> Report[Return report]
  Response -->|Rules mode or no key| Report
```

GET /api/health reports availability. GET /api/capabilities reports the server's review configuration. POST /api/analyze accepts a unified diff and a mode. The registry service deduplicates names, skips local and bundled dependencies and caches known results for ten minutes. A registry 404 is evidence of absence. Other failures stay unknown for 60 seconds. The bounded cache holds up to 500 entries.

## Local Only

```mermaid
flowchart TD
  Paste[Paste or upload] --> Editor[In-memory editor]
  Sample[Bundled sample] --> Editor
  Editor --> Core[Parse and score in browser]
  Core --> Report[Ranked local findings]
  Report --> View[Inspect evidence]
  Report --> Export[Download Markdown]
```

The initial risky sample runs locally. Local analysis makes no registry or external review request. Input edits and mode changes cancel pending work. Results retain their originating mode. Offline package findings describe uncertainty. The same diff can score differently online if registry evidence changes or a catalog deadline passes.

## Decision and advisory merge

```mermaid
flowchart TD
  Rules[Rule findings] --> Score[Weighted score]
  Score --> Verdict[Verdict]
  Rules --> Verdict
  Rules --> Redact[Redact selected context]
  Redact --> Validate[Validate advisory output]
  Validate -->|Valid| Report[Review report]
  Verdict --> Report
```

The scorer filters on rule provenance. Per-file risk is the rounded sum of file-specific weights capped at 100. Files are sorted by descending risk and then by path. The project verdict also considers critical confidence and high severity independently of the numeric score. Invalid, timed-out or unavailable advisory output leaves the completed rule review usable. See [weights, thresholds and worked example](README.md#scoring-formula--transparency-why-this-score).

## Deployment and verification

| Service           | Implemented or intended role                                                    | Evidence level                                                                                                                      |
| ----------------- | ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Review API        | Optional server-side SDK (locked version 3.8.0), structured review and fallback | Integration tests with doubles. Live calls outside the verification scope                                                           |
| Cloud Run         | Stateless container listens on PORT and serves the web build and API            | Dockerfile ready (`TRUST_PROXY_HOPS=0` default; verify the actual ingress chain before enabling proxy trust). Deployment unverified |
| Secret Manager    | Inject an optional review key at runtime                                        | Intended deployment configuration                                                                                                   |
| Cloud Build       | Build the container image                                                       | Intended deployment service                                                                                                         |
| Artifact Registry | Store a built image                                                             | Intended deployment service                                                                                                         |
| Cloud Logging     | Collect structured stdout metadata                                              | JSON logger implemented. Cloud ingestion unverified                                                                                 |

The multistage container builds under Node 22, prunes development dependencies, runs Node directly under `tini -g --` as a non-root user, and defaults `TRUST_PROXY_HOPS=0` so direct container runs ignore client-supplied `X-Forwarded-For` headers. Package analysis validates scheme prefixes (`node:`, `bun:`, `jsr:`, `npm:`, `virtual:`, `https:`) and aliases (`$lib`, `~`, `@/`, `#`) before bounded Optimal String Alignment (restricted Damerau-Levenshtein) lookalike matching (`lodahs` vs `lodash`). CLI policy checks support both `--fail-on` (`block`/`review`) and numeric `--min-score N` (`0`–`100`). The GitHub Actions workflow runs installation, static checks, backend/frontend coverage, build and Chromium tests, and scans pull-request changes offline. Branch protection and cloud resources are external configuration.

Unit tests live in `tests/unit`, API integration tests in `tests/integration`, synthetic diffs in `tests/fixtures`, and browser journeys in `tests/e2e`. The main coverage configuration instruments core, CLI and server modules except the server entry point. The separate frontend report measures instrumented web modules in the focused suite. See [verified engineering metrics in README](README.md#verified-engineering-metrics) for measured results.

## Catalog maintenance

The bundled snapshot was compared with the official schedule on December 9, 2026. An announced deprecation, an earliest shutdown date and automatic routing to another endpoint have different operational effects. One live preview previously recorded as retired is listed as a current preview with no shutdown date and was removed from the deprecated set. The detector uses a 90-day warning window for dated entries and recognizes only cataloged identifiers. [Official deprecation schedule](https://aistudio.google.com/docs/deprecations)

## Public PR import and candidate review

The browser explicitly requests a diff through GET /api/public-pr. The backend constructs a GitHub REST pull request URL from validated path components and requests the diff representation anonymously. Importing only populates the editor. Analysis uses the existing analysis endpoint and scoring pipeline. The completed review retains its input in tab memory for candidate comparison. Recheck only supports exact equal-length replacements of added lines in one hunk per patch. Overlaps and unsupported edits are rejected.

The Vercel configuration (`vercel.json`) publishes the Vite build in `dist/web`, preserves `/api` and `/api/*` responses from SPA rewrites, and routes API requests through `api/[...route].ts`. The serverless handler constructs the same Hono application (`createApp()`) as the standalone Node server. Interactive Team Workflow exports generate Markdown PR checklists/comments, redacted JSON reports, SARIF 2.1.0 logs, and SHA-pinned GitHub Actions CI workflows (`--min-score` / `--fail-on`). Hosted routing and external service availability require live verification.
