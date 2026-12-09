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
![Vitest](https://img.shields.io/badge/Vitest-772%20Tests-6E9F18?style=flat-square)
![Playwright](https://img.shields.io/badge/Playwright%20%2B%20axe-0%20Violations-2EAD33?style=flat-square)

![TrustGate workspace showing BLOCK verdict, Trust Score breakdown, and interactive file-risk filters](docs/screens/dashboard.jpg)

---

## Problem & Why TrustGate Wins

AI coding speed shifts engineering effort into a **verification tax** — reviewing pull requests that can quietly introduce leaked credentials, hallucinated or typosquatted packages, prompt-injected agent instruction files, retiring model endpoints, untested logic, or risky code sinks ([DORA research](https://dora.dev/insights/balancing-ai-tensions/), [USENIX Security package hallucination study](https://www.usenix.org/conference/usenixsecurity25/presentation/spracklen), [Truffle Security Google API key exposure report](https://trufflesecurity.com/blog/google-api-keys-werent-secrets-but-then-gemini-changed-the-rules)).

Most tools stop at passive warnings. TrustGate turns a unified diff into a complete, auditable remediation loop:

1. **Import**: Paste a diff, upload `.diff`/`.patch`, load synthetic samples, or import a public GitHub PR URL (`github.com/{owner}/{repo}/pull/{number}`).
2. **Analyze**: Run 7 deterministic detectors in-browser (**Local Only** by default) or online with npm registry lookups and optional redacted Gemini advisory review.
3. **Understand**: Inspect ranked files, interactive filters, line-level redacted evidence, confidence ratings, and the collapsible **"Why this score?"** rule deduction breakdown.
4. **Fix**: Review unified suggestion patches (with added/removed diff highlighting) and generated test snippets, clearly separated from deterministic scoring.
5. **Recheck**: Select patches (or edit a candidate diff in memory) and compare **Original vs. Candidate Trust Score**, verdict delta, and resolved/remaining/newly introduced findings before changing files on disk.
6. **Export**: Download redacted Markdown or JSON audit reports, copy a formatted GitHub PR comment, or generate a ready-to-paste SHA-pinned `.github/workflows/trustgate.yml` CI gate using `--min-score`.

---

## Complete Feature Breakdown

### Three Explicit Analysis Modes

| Mode                 | Execution Boundary                              | Package Verification           | Gemini Advisory Review            | Disclosure                                           |
| -------------------- | ----------------------------------------------- | ------------------------------ | --------------------------------- | ---------------------------------------------------- |
| **Local Only**       | Browser memory only (default)                   | Offline lookalike & syntax     | Disabled                          | Zero network requests; hides public PR remote fetch  |
| **Online Rules**     | Backend Hono API (`/api/analyze`)               | Live npm registry (`npm:`/404) | Disabled                          | Sends diff to server; discloses package names only   |
| **Gemini AI Review** | Backend API + optional Gemini (`@google/genai`) | Live npm registry              | Advisory summary, patches & tests | Sends redacted excerpts; zero voting weight on score |

Use **Try AI Review with sample** to inspect the full remediation workflow on synthetic code without touching external repositories until you click **Analyze changes**.

### Seven Deterministic Detectors

| Detector              | Risk Covered                                    | Highlights & Hardening                                                                                                                                                                                                                 | Known Limitation                                    |
| --------------------- | ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| **Secrets**           | Exposed keys, tokens, passwords, private keys   | Handles long lines, password assignments, `.env` additions, idempotent `[REDACTED:...]` masking, rotation guidance                                                                                                                     | Unrecognized custom secret formats can pass         |
| **Packages**          | Invented, brand-new, or lookalike dependencies  | Scoped packages, `NOT_BARE` alias/scheme safety (`node:`, `bun:`, `jsr:`, `npm:`, `$lib`, `@/`), bounded Optimal String Alignment transpositions (`lodahs` vs `lodash`), status `Verified` / `Not found` / `Suspicious` / `Unverified` | Offline runs mark package existence as unverified   |
| **Agent Rules**       | Prompt injection & malicious agent instructions | Detects invisible Unicode, override directives, suspicious shell commands, encoded payloads, credential exfiltration rules                                                                                                             | Instructional examples can match conservatively     |
| **Deprecated Models** | Stale/retiring AI model identifiers             | Bundled schedule catalog (`2026-12-09` snapshot) with 90-day warnings, shutdown dates, `gemini-3.5-flash` -> `gemini-3.6-flash` reroutes, official replacements                                                                        | Bundled catalog requires periodic updates           |
| **Missing Tests**     | Logic changes shipped without tests             | Flags modified source without accompanying test diffs, removed tests, skipped tests                                                                                                                                                    | Repo tests outside the diff may already cover code  |
| **Risky Code**        | Dangerous execution & DOM/injection sinks       | Linear-time matching (`eval`/`new Function`, HTML sinks, unsafe shell/execution) with concrete fix hints                                                                                                                               | Pattern matching does not trace cross-file dataflow |
| **PR Size**           | Oversized, error-prone pull requests            | Counts changed files + added/removed lines (Medium `>400` lines / `>15` files; High `>1000` lines / `>40` files) + Smart PR Split guidance                                                                                             | Excludes recognized lockfiles & generated artifacts |

### Scoring Formula & Transparency ("Why this score?")

- Multiply each **rule** finding's severity weight (`critical: 40`, `high: 20`, `medium: 8`, `low: 3`) by its confidence factor (`high: 1`, `medium: 0.7`, `low: 0.4`).
- Subtract total rule deductions from `100`, round once to the nearest integer, and floor at `0` (e.g., `high × medium (14) + low × high (3) = 17` deductions -> Trust Score **83**, Verdict **REVIEW**).
- **BLOCK** triggers on any `critical` rule finding with `medium` or `high` confidence. **REVIEW** triggers on any `high` rule finding or a score `< 60`. Remaining results receive **MERGE**.
- **AI advisory findings carry zero weight** in both the Trust Score and verdict. Trust Score is a heuristic signal, never a safety guarantee.

### Remediation, Fix & Recheck, and Team Workflow Exports

![TrustGate remediation view with unified patch preview, in-memory Fix and Recheck comparison, checklist export, and CI workflow generator](docs/screens/remediation.jpg)

- **Public PR Import (`GET /api/public-pr`)**: Validates canonical `https://github.com/{owner}/{repo}/pull/{number}` URLs, targets fixed `api.github.com` endpoints with `redirect: "error"`, enforces a 6-second timeout and 200,000-character / 800 KB / 300-file limits, rate-limits per IP, and disables itself cleanly in **Local Only** mode.
- **Patch Preview & Selective Recheck**: Displays AI-proposed patches with line-level `+` / `-` styling, plain-text XSS-safe rendering, unverified labels, Copy/Download `.patch`, strict unified diff hunk validation, selective in-memory patch application (`applySuggestions`), and editable candidate diff recheck showing **Original vs. Candidate Trust Score**, delta, and resolved/remaining/newly introduced findings.
- **Redacted Exports & Team Governance**:
  - **Markdown Checklist & JSON Report**: Includes per-detector execution status (`passed` / `flagged` / `not-run`), score breakdown, remediation priorities, findings with redacted evidence, AI notes, candidate recheck summary, and limitations.
  - **PR Comment & CI Gate Generator**: Generates a ready-to-paste Markdown PR comment and customizable `.github/workflows/trustgate.yml` (with SHA-pinned checkout/setup-node actions, `permissions: contents: read`, `persist-credentials: false`, and configurable `--min-score` + `--fail-on`).

![TrustGate clean PR MERGE verdict scoring 100 out of 100](docs/screens/merge.jpg)

---

## Architecture Overview

```mermaid
flowchart TD
  Browser["Browser Dashboard (React + Vite)"] --> LocalCore["In-Browser Core Engine (Local Only)"]
  Browser -->|"Online Rules / AI Review"| ApiEntry["Node Server or Vercel Adapter (api/[...route].ts)"]
  CLI["Offline CLI Scanner (--min-score / --fail-on)"] --> Core["Shared Deterministic Engine (src/core)"]
  ApiEntry --> HonoApp["Hono API (Security Headers + Proxy-Hardened Rate Limit)"]
  HonoApp --> Core
  HonoApp --> NpmReg["npm Registry Client (Deduplicated + Bounded TTL Cache)"]
  HonoApp --> GitHubPR["Public GitHub PR Import (Fixed Host + redirect: error)"]
  HonoApp --> Redactor["Secret Redactor + Context Builder"]
  Redactor --> Gemini["Optional Gemini SDK (@google/genai, 12s Budget + Schema Check)"]
```

See [architecture documentation](ARCHITECTURE.md) and [security & reporting](SECURITY.md) for trust boundaries, Cloud Run / ALB proxy hop guidance (`TRUST_PROXY_HOPS`), and full threat mitigations.

---

## Verified Quality & Security Metrics

| Area                        | Command                                                     | Measured Result                                                                                                                                                                                                    |
| --------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Static checks               | `npm run format:check && npm run lint && npm run typecheck` | Prettier, strict ESLint, and TypeScript (`tsc`) checks all passed (`exit code 0`).                                                                                                                                 |
| Unit & API integration      | `npm test`                                                  | **772 tests passed across 41 test files**, including Hono HTTP, security, public PR, CLI `--min-score`, and Vercel serverless entry point tests.                                                                   |
| Core, server & CLI coverage | `npm run test:coverage`                                     | **99.18% lines**, **97.94% statements**, **99.05% functions**, **94.18% branches**.                                                                                                                                |
| Frontend coverage           | `npm run test:frontend:coverage`                            | **59 tests across 7 files** — **99.05% lines**, **97.91% statements**, **99.36% functions**, **91.38% branches**.                                                                                                  |
| Production bundle           | `npm run build`                                             | Client: HTML **0.82 kB** (`0.44 kB` gzip), JS **372.67 kB** (`117.42 kB` gzip), CSS **10.11 kB** (`3.17 kB` gzip) + compiled Node server (`dist/node`).                                                            |
| Browser & accessibility     | `npm run test:e2e && npm run test:a11y`                     | **15 Playwright Chromium tests passed** (`320px`–`1440px` reflow, keyboard navigation, clipboard, PR import, selective recheck); **2 `@axe` tests passed with 0 WCAG A/AA violations**.                            |
| Repository hygiene          | Git & attribution audit                                     | Single branch `main`, `< 1 MB` source footprint, `0` tracked `.env*` secrets or disallowed tool references.                                                                                                        |
| External live endpoints     | Live verification scope                                     | Hosted `trust-gate-two.vercel.app`, live Gemini API key calls, live GitHub PR fetches, live npm lookups, Docker daemon build, and Lighthouse CLI audit were not executed in this offline verification environment. |

---

## Quick Start

### 1. Run Locally (Web + API)

Requires **Node.js >= 22.13.0**. In PowerShell from the repository root:

```powershell
npm.cmd ci
npm.cmd run dev
```

Open `http://localhost:5173` (Vite proxies `/api/*` to the Hono backend on port `8080`). For a local production run:

```powershell
npm.cmd run build
npm.cmd start
```

Configure optional Gemini review via environment variables outside the repository (see [.env.example](.env.example)).

### 2. Offline CLI & CI Policy Gate

```powershell
npm.cmd run build
npm.cmd run --silent scan -- --file .\changes.diff --fail-on review --min-score 70
```

- **Exit codes**: `0` acceptable, `1` policy violation (`BLOCK`, `--fail-on review`, or Trust Score `< --min-score`), `2` invalid options or unreadable input.
- Reads `.trustgateignore` cleanly and masks recognized secrets in text and `--format json` output.

### 3. Deploy to Vercel or Cloud Run

- **Vercel**: [vercel.json](vercel.json) builds `dist/web`, rewrites non-API routes to `/index.html`, and maps `/api/*` to [api/[...route].ts](api/%5B...route%5D.ts) backed by Hono `createApp()`.
- **Docker / Cloud Run**: Multi-stage non-root Node 22 container in [Dockerfile](Dockerfile) honoring `PORT`. Set `TRUST_PROXY_HOPS=1` on direct Cloud Run (`.run.app`) or `TRUST_PROXY_HOPS=2` behind a Google Cloud External Application Load Balancer (`0` by default for direct connections).

---

**Built with Antigravity IDE.**
