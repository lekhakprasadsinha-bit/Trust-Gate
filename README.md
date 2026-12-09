<!-- Built with Antigravity IDE -->

# TrustGate

TrustGate turns a unified diff into one pull-request decision: **MERGE**, **REVIEW**, or **BLOCK**. Seven rules produce a Trust Score from 0 to 100. Reviewers can trace the decision to ranked files, line evidence and confidence. Optional online review adds explanations, suggested patches and missing-test examples.

![Local Only dashboard with the synthetic risky sample](docs/screens/dashboard.jpg)

## Why review the diff?

Time saved generating code can be spent auditing it. DORA calls this the verification tax. A USENIX Security study observed invented package references in generated Python and JavaScript. Truffle Security identified 2,863 live Google API keys vulnerable to the specific access expansion it tested. These findings motivate checks for package names and credentials alongside changes to agent instructions, model references, tests, code and PR size.

[DORA research](https://dora.dev/insights/balancing-ai-tensions/) · [Package hallucination study](https://www.usenix.org/conference/usenixsecurity25/presentation/spracklen) · [Key exposure report](https://trufflesecurity.com/blog/google-api-keys-werent-secrets-but-then-gemini-changed-the-rules)

## Run on Windows

Use Node.js 22.13.0 or newer. From the project directory in PowerShell:

```powershell
npm.cmd ci
npm.cmd run dev
```

Open http://localhost:5173. Vite proxies API calls to the backend on port 8080. For production, stop the development process and run:

```powershell
npm.cmd run build
npm.cmd start
```

Open http://localhost:8080. Local Only works without credentials. For optional online explanations, supply the review key described in `.env.example` through the server environment before startup.

## Review a change

1. Select **Risky AI PR** or **Clean PR**, paste a unified diff, or upload a patch. Samples and uploads populate the editor.
2. Keep **Local Only** enabled for browser-side analysis. Disable it to send the diff to the backend for registry checks and optional advisory review. For direct connections, `TRUST_PROXY_HOPS` defaults to `0` (ignoring `X-Forwarded-For`); set `TRUST_PROXY_HOPS=1` on direct Cloud Run (`.run.app`) or `TRUST_PROXY_HOPS=2` behind a Google Cloud External Application Load Balancer.
3. Select **Analyze changes**. Read the verdict, then inspect the highest-risk files, finding confidence and evidence. A MERGE verdict still requires normal human review.
4. Copy the checklist or download Markdown. Review suggested patches and tests before applying or running them.

[Risky sample verdict](docs/screens/block.jpg) · [Clean sample verdict](docs/screens/merge.jpg)

After building, scan a saved diff offline:

```powershell
npm.cmd run --silent scan -- --file .\changes.diff --fail-on review
```

The default exit codes are 0 for MERGE or REVIEW, 1 for BLOCK, and 2 for invalid input or an unreadable file. The example also fails REVIEW. GitHub Actions builds the CLI and scans pull-request changes on Node 22.

## What each detector sees

| Detector          | Risk                                      | Example                                                                | Limitation                                          |
| ----------------- | ----------------------------------------- | ---------------------------------------------------------------------- | --------------------------------------------------- |
| Secrets           | Credential exposure                       | Added private-key header                                               | Unrecognized secrets can pass                       |
| Packages          | Invented, young or lookalike dependencies | Registry reports a package missing or less than 30 days old            | Offline analysis cannot establish package existence |
| Agent rules       | Hidden or overriding instructions         | Invisible Unicode in an instruction file                               | Legitimate instructional examples can match         |
| Deprecated models | Stale service identifiers                 | Listed endpoint within 90 days of scheduled retirement                 | Bundled catalog requires maintenance                |
| Missing tests     | Logic changes without test additions      | Changed implementation with no accompanying test diff                  | Tests elsewhere may already cover it                |
| Risky code        | Dangerous execution or rendering          | Untrusted-looking assignment to innerHTML                              | Pattern matching cannot trace data provenance       |
| PR size           | Review burden                             | Over 400 changed lines or 15 files, high above 1,000 lines or 40 files | Excludes recognized generated files and lockfiles   |

## How the decision works

Multiply each rule finding's severity weight (critical 40, high 20, medium 8, low 3) by its confidence factor (high 1, medium 0.7, low 0.4). Subtract the sum from 100, round once, and floor at zero. A high-severity, medium-confidence finding and a low-severity, high-confidence finding yield **83** (100 − 14 − 3) and **REVIEW**. A critical rule finding with medium or high confidence triggers BLOCK at any score. Otherwise, any high finding or a score below 60 triggers REVIEW. All remaining results receive MERGE. The score is a heuristic. Advisory findings carry no voting weight.

## Developer workflows

| Area                   | Output available to the reviewer                                    |
| ---------------------- | ------------------------------------------------------------------- |
| Debugging              | Evidence, file locations and optional explanations                  |
| Testing assistance     | Missing-test findings and suggested test text for human review      |
| Codebase intelligence  | File risk ranking within the supplied diff                          |
| Developer productivity | Offline CLI and CI exit policy                                      |
| Documentation          | Exportable Markdown checklist                                       |
| Code review            | One deterministic verdict with separately labeled advisory findings |

## Verification

Measured on Windows with Node 24.22.1. Run the browser checks after building and installing their separate dependencies.

```powershell
npm.cmd ci --prefix tests/e2e
node tests/e2e/node_modules/@playwright/test/cli.js install chromium
npm.cmd run test:e2e
npm.cmd run test:a11y
```

| Area                               | Implementation evidence                                                    | Command                                   | Observed status                                                                                                                                           |
| ---------------------------------- | -------------------------------------------------------------------------- | ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Code quality                       | ESLint, TypeScript and Prettier configurations                             | npm run lint / typecheck / format:check   | Verified                                                                                                                                                  |
| Security and problem alignment     | Detector, scoring, proxy-trust, clean-fixture and API tests                | npm test                                  | 680 tests passed across 37 files                                                                                                                          |
| Coverage                           | V8, configured core/server/CLI scope                                       | npm run test:coverage                     | Lines 99.12%, statements 98.09%, branches 94.22%, functions 99.04%. Lines by area: core 693/693, server 373/376, CLI 65/72                                |
| Frontend                           | Instrumented modules in browser unit suite                                 | npm run test:frontend:coverage            | 32 tests, 184/185 lines (99.45%), branches 96.94%. This report does not measure every screen interaction                                                  |
| Efficiency                         | Vite production output                                                     | npm run build                             | HTML 0.52 kB, JS 354.74 kB, CSS 6.36 kB. Gzip respectively 0.32, 111.84 and 2.23 kB                                                                       |
| Accessibility and browser behavior | Keyboard, responsive, Local Only isolation, clipboard and axe in tests/e2e | npm run test:e2e / test:a11y / Lighthouse | 14 Playwright tests and 2 axe scans passed (0 violations); Lighthouse: Accessibility 100, Performance 99, Best Practices 96, SEO 91                       |
| Service integration                | API integration tests, Dockerfile and CI workflow                          | npm test / npm run build                  | Mocked integration verified. Local Docker daemon not running, Node 22 runtime not installed locally, and GEMINI_API_KEY unset (live Gemini calls pending) |

For the risky sample (`BLOCK`, Trust Score **0**: 1 Critical, 4 High, 0 Medium, 4 Low; Clean PR: `MERGE`, **100**), 100 warm iterations after one warm-up produced median local engine time **0.29 ms** and in-process rules API time **0.59 ms**, including JSON response consumption. The measurements used Node 24.22.1 on Windows with registry lookups disabled. Browser rendering, network transit and external review add separate costs. Screenshots use Chromium rendering the actual built assets with local file-backed requests.

TrustGate primarily inspects JavaScript and TypeScript changes. A diff lacks full repository and runtime context. False positives and missed risks are possible. Automated accessibility checks cover only tested states. See [architecture](ARCHITECTURE.md) and [security and reporting](SECURITY.md).

## Acknowledgements

Security audit fixes (`TRUST_PROXY_HOPS=0` direct-connection default and Cloud Run proxy-chain verification, transposition-aware package lookalike detection), real-browser clipboard and Lighthouse verification, and final documentation updates were completed with **Google Antigravity**.
