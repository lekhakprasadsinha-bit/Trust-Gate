<!-- Built with Antigravity IDE -->

# TrustGate

TrustGate turns a unified diff into one pull-request decision: **MERGE**, **REVIEW**, or **BLOCK**. Seven rules produce a Trust Score from 0 to 100. Reviewers can trace the decision to ranked files, line evidence and confidence. Optional online review adds explanations, suggested patches and missing-test examples.

![Local Only dashboard with the synthetic risky sample](docs/screens/dashboard.jpg)

## Why review the diff?

Time saved generating code can be spent auditing it. DORA calls this the verification tax. A USENIX Security study observed invented package references in generated Python and JavaScript. Truffle Security identified 2,863 live Google API keys vulnerable to the specific access expansion it tested. These findings motivate checks for package names and credentials alongside changes to agent instructions, model references, tests, code and PR size.

[DORA research](https://dora.dev/insights/balancing-ai-tensions/) Â· [Package hallucination study](https://www.usenix.org/conference/usenixsecurity25/presentation/spracklen) Â· [Key exposure report](https://trufflesecurity.com/blog/google-api-keys-werent-secrets-but-then-gemini-changed-the-rules)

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
3. Select **Analyze changes**. Read the verdict, inspect **Why this score?**, filter or search ranked file risks, and check finding confidence and evidence. A MERGE verdict still requires normal human review.
4. Copy the checklist or download the redacted Markdown or JSON report. Review suggested patches, tests, and candidate rechecks before applying or running them.

[Risky sample verdict](docs/screens/block.jpg) Â· [Clean sample verdict](docs/screens/merge.jpg)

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

Multiply each rule finding's severity weight (critical 40, high 20, medium 8, low 3) by its confidence factor (high 1, medium 0.7, low 0.4). Subtract the sum from 100, round once, and floor at zero. A high-severity, medium-confidence finding and a low-severity, high-confidence finding yield **83** (100 âˆ’ 14 âˆ’ 3) and **REVIEW**. A critical rule finding with medium or high confidence triggers BLOCK at any score. Otherwise, any high finding or a score below 60 triggers REVIEW. All remaining results receive MERGE. The score is a heuristic. Advisory findings carry no voting weight.

## Developer workflows

| Area                      | Command                                 | Observed status                                                                                                                                                               |
| ------------------------- | --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Static checks             | npm run lint / typecheck / format:check | ESLint, strict TypeScript and formatting checks passed.                                                                                                                       |
| Unit and API integration  | npm test                                | 722 tests passed in 40 files, including HTTP requests through the serverless entry point.                                                                                     |
| Core, server and CLI      | npm run test:coverage                   | 99.08% lines, 97.84% statements, 98.74% functions, 94.03% branches.                                                                                                           |
| Frontend                  | npm run test:frontend:coverage          | 98.96% lines, 97.71% statements, 99.29% functions, 92.06% branches.                                                                                                           |
| Production build          | npm run build                           | HTML 0.82 kB, JavaScript 366.84 kB, CSS 7.31 kB. Gzip sizes were 0.45, 115.42 and 2.39 kB respectively.                                                                       |
| Browser and accessibility | npm run test:e2e / test:a11y            | 15 Chromium tests passed against the built Node server, including 2 dedicated axe tests. Zero violations in the tested states. Lighthouse was not measured for this revision. |
| External services         | Live endpoint checks                    | Hosted API, live AI output, GitHub retrieval and npm verification remain unverified from this environment.                                                                    |

TrustGate primarily inspects JavaScript and TypeScript changes. A diff lacks full repository and runtime context. False positives and missed risks are possible. Automated accessibility checks cover only tested states. See [architecture](ARCHITECTURE.md) and [security and reporting](SECURITY.md).

## Review a public change

1. Start in Local Only and analyze the risky or clean sample. Review the rule deductions, detector counts and first recommended action.
2. Turn off Local Only and select Online Rules or AI Review. Enter a public GitHub pull-request URL and choose **Load public diff**. Inspect the retrieved text before choosing **Analyze changes**. The sample review shortcut loads synthetic code and waits for this same submission.
3. For a successful advisory review, inspect each patch and suggested test, then copy or download it. Select exact replacement patches and choose **Recheck selected patches** (or **Recheck edited diff locally**) to compare two browser-only rule runs. Registry results can differ from the original online run. Test suggestions have not been executed.

Built with Antigravity IDE.
