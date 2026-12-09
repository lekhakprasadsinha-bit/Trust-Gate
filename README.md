<!-- Built with Antigravity IDE -->

# TrustGate

**`IMPORT -> ANALYZE -> UNDERSTAND -> FIX -> RECHECK -> EXPORT`**

Deterministic security, reliability, and AI-code risk gating for pull requests — combining zero-egress browser analysis, transparent weighted scoring, SSRF-hardened public PR import, optional Gemini remediation insights, in-memory fix verification, and team CI/CD workflow exports.

**Live App:** [https://trust-gate-two.vercel.app/](https://trust-gate-two.vercel.app/)

![Built with Antigravity IDE](https://img.shields.io/badge/Built%20with-Antigravity%20IDE-059669?style=flat-square)
![TypeScript](https://img.shields.io/badge/TypeScript-Strict-3178C6?style=flat-square)
![React 19](https://img.shields.io/badge/React-19-149ECA?style=flat-square)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?style=flat-square)
![Hono](https://img.shields.io/badge/Hono-Serverless%20%2B%20Node-E36002?style=flat-square)
![Gemini](https://img.shields.io/badge/Gemini-Advisory%20AI-4285F4?style=flat-square)
![Vitest](https://img.shields.io/badge/Vitest-908%20Tests-6E9F18?style=flat-square)
![Playwright](https://img.shields.io/badge/Playwright%20%2B%20axe-0%20Violations-2EAD33?style=flat-square)

![TrustGate workspace showing header, Trust Score Ring, BLOCK verdict breakdown, and Risk Intelligence Matrix](docs/screenshots/dashboard-overview.png)

---

## Problem & Why TrustGate Stands Out

AI coding speed shifts engineering effort into a **verification tax** — reviewing pull requests that can quietly introduce leaked credentials, hallucinated or typosquatted packages, prompt-injected agent instruction files, retiring model endpoints, untested logic, or risky code sinks ([DORA research](https://dora.dev/insights/balancing-ai-tensions/), [USENIX Security package hallucination study](https://www.usenix.org/conference/usenixsecurity25/presentation/spracklen), [Truffle Security Google API key exposure report](https://trufflesecurity.com/blog/google-api-keys-werent-secrets-but-then-gemini-changed-the-rules)).

Passive linters leave reviewers stranded with noisy alerts. TrustGate turns a raw unified diff into an end-to-end, local-first remediation loop:

1. **Import**: Paste a unified diff, upload `.diff`/`.patch`, load synthetic examples, or import a canonical public GitHub PR (`https://github.com/{owner}/{repo}/pull/{number}`).
2. **Analyze**: Execute 7 deterministic rule detectors locally in the browser (**Local Only** default with zero network calls) or online with bounded npm verification and redacted Gemini advisory review.
3. **Understand**: Slice findings in the interactive **Risk Intelligence Matrix** and multi-facet filters, inspect redacted evidence with BiDi/control-character safety (`<U+XXXX>`), and audit the **"Why this score?"** deduction breakdown.
4. **Fix**: Inspect unified diff patches (with line-level `-`/`+` highlighting) and generated test scaffolds, isolated cleanly from deterministic rule scoring.
5. **Recheck**: Select validated patches (`safePath` + strict hunk matching) or edit a candidate diff in memory and track **Trust Recovery Timeline** (`Baseline Scan -> Patch Applied -> Verified Recheck` + score delta).
6. **Export**: Download redacted Markdown checklists, structured JSON audit logs, or SARIF 2.1.0 files (`trustgate-review.sarif`), copy mention-safe GitHub PR comments, or generate a SHA-pinned `.github/workflows/trustgate.yml` CI gate with `--min-score`.

---

## Complete Feature Matrix

### Three Explicit Analysis Modes

| Mode                 | Execution Boundary                              | Package Verification           | Gemini Advisory Review            | Disclosure                                           |
| -------------------- | ----------------------------------------------- | ------------------------------ | --------------------------------- | ---------------------------------------------------- |
| **Local Only**       | Browser memory only (default)                   | Offline lookalike & syntax     | Disabled                          | Zero network requests; hides public PR remote fetch  |
| **Online Rules**     | Backend Hono API (`/api/analyze`)               | Live npm registry (`npm:`/404) | Disabled                          | Sends diff to server; discloses package names only   |
| **Gemini AI Review** | Backend API + optional Gemini (`@google/genai`) | Live npm registry              | Advisory summary, patches & tests | Sends redacted excerpts; zero voting weight on score |

Use **Try AI Review with sample** to stage the synthetic risky diff in AI Review mode without sending data until you explicitly select **Analyze changes**.

### Seven Deterministic Detectors

| Detector              | Risk Covered                                    | Highlights & Hardening                                                                                                                                                                                                                 | Known Limitation                                    |
| --------------------- | ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| **Secrets**           | Exposed keys, tokens, passwords, private keys   | Handles long lines (`fullText`), password assignments, `.env` additions, idempotent `[REDACTED:...]` masking across UI and all exports, rotation guidance                                                                              | Unrecognized custom secret formats can pass         |
| **Packages**          | Invented, brand-new, or lookalike dependencies  | Scoped packages, `NOT_BARE` alias/scheme safety (`node:`, `bun:`, `jsr:`, `npm:`, `$lib`, `@/`), bounded Optimal String Alignment transpositions (`lodahs` vs `lodash`), status `Verified` / `Not found` / `Suspicious` / `Unverified` | Offline runs mark package existence as unverified   |
| **Agent Rules**       | Prompt injection & malicious agent instructions | Detects invisible Unicode tags/BiDi, override directives, suspicious shell commands, encoded payloads, credential exfiltration rules                                                                                                   | Instructional examples can match conservatively     |
| **Deprecated Models** | Stale/retiring AI model identifiers             | Bundled schedule catalog (`2026-12-09` snapshot) with 90-day warnings, shutdown dates, `gemini-3.5-flash` -> `gemini-3.6-flash` reroutes, official replacements                                                                        | Bundled catalog requires periodic updates           |
| **Missing Tests**     | Logic changes shipped without tests             | Flags modified source without accompanying test diffs, removed tests, skipped tests                                                                                                                                                    | Repo tests outside the diff may already cover code  |
| **Risky Code**        | Dangerous execution & DOM/injection sinks       | Linear-time matching (`eval`/`new Function`, HTML sinks, unsafe shell/SQL/TLS/random) with concrete fix hints                                                                                                                          | Pattern matching does not trace cross-file dataflow |
| **PR Size**           | Oversized, error-prone pull requests            | Counts changed files + added/removed lines (Medium `>400` lines / `>15` files; High `>1000` lines / `>40` files) + Smart PR Split guidance                                                                                             | Excludes recognized lockfiles & generated artifacts |

### Scoring Formula & Transparency ("Why this score?")

- Multiply each **rule** finding's severity weight (`critical: 40`, `high: 20`, `medium: 8`, `low: 3`) by its confidence factor (`high: 1`, `medium: 0.7`, `low: 0.4`).
- Subtract total rule deductions from `100`, round once to the nearest integer, and floor at `0` (e.g., `high × medium (14) + low × high (3) = 17` deductions -> Trust Score **83**, Verdict **REVIEW**).
- **BLOCK** triggers on any `critical` rule finding with `medium` or `high` confidence. **REVIEW** triggers on any `high` rule finding or a score `< 60`. Remaining results receive **MERGE**.
- **AI advisory findings carry zero weight** in both the Trust Score and verdict. Trust Score is a heuristic signal, never a safety guarantee.

### Remediation, Fix & Recheck, and Team Workflow Exports

![TrustGate remediation workflow showing findings filters, patch preview, Trust Recovery Timeline, SARIF export, and CI gate workflow](docs/screenshots/remediation-workflow.png)

- **Risk Intelligence Matrix & Interactive Filters**: Clickable detector × file grid synced with Severity, Detector, Source, and File path filters, auto-expanded top-risk findings, and keyboard-navigable filter chips.
- **Public PR Import (`GET /api/public-pr`)**: Validates canonical `https://github.com/{owner}/{repo}/pull/{number}` URLs, targets fixed `api.github.com` endpoints with `redirect: "error"` and `credentials: "omit"`, enforces a 6-second timeout and 200,000-character / 800 KB / 300-file limits, rate-limits per IP, and disables itself cleanly in **Local Only** mode.
- **Patch Preview, Selective Recheck & Recovery Timeline**: Displays unified diff patches with line-level additions/removals, plain-text XSS-safe rendering, unverified warnings, Copy/Download `.patch`, strict hunk validation (`safePath`), selective in-memory patch application (`applySuggestions`), editable candidate recheck, and the **Trust Recovery Timeline**.
- **Redacted Exports & Team Governance**:
  - **Markdown Checklist, JSON & SARIF 2.1.0**: Includes per-detector execution status (`passed` / `flagged` / `not-run`), score breakdown, remediation priorities, findings with redacted evidence, BiDi/mention-neutralized Markdown code blocks, SARIF 2.1.0 (`trustgate-review.sarif`), and limitations.
  - **PR Comment & CI Gate Generator**: Generates a mention-safe GitHub PR comment and customizable `.github/workflows/trustgate.yml` (SHA-pinned `actions/checkout` and `actions/setup-node`, `permissions: contents: read`, `persist-credentials: false`, configurable `--min-score` and `--fail-on`).

---

## Architecture Overview

```mermaid
flowchart TD
  Browser["Browser Dashboard (React 19 + Vite)"] --> LocalCore["In-Browser Core Engine (Local Only)"]
  Browser -->|"Online Rules / AI Review"| ApiEntry["Node Server or Vercel Adapter (api/[...route].ts)"]
  CLI["Offline CLI Scanner (--min-score / --fail-on)"] --> Core["Shared Deterministic Engine (src/core)"]
  ApiEntry --> HonoApp["Hono API (CSP/HSTS/No-Store + TRUST_PROXY_HOPS Rate Limit)"]
  HonoApp --> Core
  HonoApp --> NpmReg["npm Registry Client (Deduplicated + Bounded TTL Cache)"]
  HonoApp --> GitHubPR["Public GitHub PR Import (Fixed Host + redirect: error)"]
  HonoApp --> Redactor["Secret Redactor + Context Builder"]
  Redactor --> Gemini["Optional Gemini SDK (@google/genai, 12s Budget + Schema Check)"]
```

See [architecture documentation](ARCHITECTURE.md) and [security & reporting](SECURITY.md) for trust boundaries, `TRUST_PROXY_HOPS` ingress guidance, and full threat mitigations.

---

## Verified Engineering Metrics

| Area                           | Command                                                     | Local Result                                                                                                                                                            |
| ------------------------------ | ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Static checks & code quality   | `npm run format:check`, `npm run lint`, `npm run typecheck` | Formatting, strict ESLint (`jsx-a11y`), and strict TypeScript passed (`exit code 0`, zero `any`, zero unused exports)                                                   |
| Unit & integration test suite  | `npm test`                                                  | **908 passed across 44 files** (`0` skipped)                                                                                                                            |
| Core, server & CLI coverage    | `npm run test:coverage`                                     | **97.60% statements**, **94.05% branches**, **98.14% functions**, **99.28% lines**                                                                                      |
| Frontend coverage              | `npm run test:frontend:coverage`                            | **90 tests across 9 files** — **98.28% statements**, **92.40% branches**, **99.50% functions**, **99.22% lines**                                                        |
| Production bundle              | `npm run build`                                             | HTML **0.82 kB** (`0.45 kB` gzip), JS **382.11 kB** (`120.78 kB` gzip), CSS **14.51 kB** (`4.20 kB` gzip) + Node server build (`0` server SDK/env leaks in `dist/web`)  |
| Browser E2E & WCAG 2.2 AA a11y | `npm run test:e2e`, `npm run test:a11y`                     | **29 Playwright Chromium tests passed** (`320px`–`1440px` `0px` overflow, keyboard focus rings, clipboard, local privacy); **12 `@axe` tests passed with 0 violations** |
| Repository source footprint    | Tracked/source size scan                                    | **~1,170 KB** (well under `10 MB`; both PNG screenshots in `docs/screenshots/` under `260 KB`)                                                                          |
| External services & runtime    | Live provider boundaries                                    | Hosted `trust-gate-two.vercel.app`, live Gemini/GitHub/npm APIs, `npm audit` DNS, Docker daemon build, and Lighthouse CLI are outside offline verification scope        |

Online review integration tests used mocked upstream responses; E2E and `@axe` browser tests ran against the local built Node server (`dist/node/server/index.js`).

---

## Quick Start

### 1. Run Locally (Web + API)

Requires **Node.js >= 22.13.0**. In Windows PowerShell from the repository root:

```powershell
npm.cmd ci
npm.cmd run dev
```

Open `http://localhost:5173` (Vite proxies `/api/*` to the Hono backend on port `8080`). For a local production run:

```powershell
npm.cmd run build
npm.cmd start
```

Configure optional Gemini review via runtime environment variables outside version control (see [.env.example](.env.example)).

### 2. Offline CLI & CI Policy Gate

```powershell
npm.cmd run build
npm.cmd run --silent scan -- --file .\changes.diff --fail-on review --min-score 70
```

- **Exit codes**: `0` acceptable, `1` policy violation (`BLOCK`, `--fail-on review`, or Trust Score `< --min-score`), `2` invalid options or unreadable input.
- Enforces literal repository-relative `.trustgateignore` exclusions without allowing backslash traversal, and masks secrets and control/BiDi characters in both text and `--format json` output.

### 3. Deploy to Vercel or Cloud Run

- **Vercel**: [vercel.json](vercel.json) builds `dist/web`, mirrors Hono security headers (`CSP`, `HSTS`, `X-Frame-Options: DENY`, `Permissions-Policy`, API `no-store`), rewrites non-API routes to `/index.html`, and maps `/api/*` to [api/[...route].ts](api/%5B...route%5D.ts) backed by Hono `createApp()`.
- **Docker / Cloud Run**: Multi-stage non-root Node 22 container in [Dockerfile](Dockerfile) honoring `PORT`. Configure `TRUST_PROXY_HOPS` strictly to match verified ingress hops as documented in [SECURITY.md](SECURITY.md).

---

## Development Environment

Built with **Antigravity IDE**.
