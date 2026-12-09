<!-- Built with Antigravity IDE -->

# Security and vulnerability reporting

Report a suspected vulnerability privately to the repository maintainer. Use private vulnerability reporting on the repository if enabled. Include the affected version, a minimal synthetic diff, the observed behavior and expected protection. Keep production code, credentials and personal data out of reports.

## Processing boundaries

Local Only runs the parser, detectors and scorer in browser memory. Online mode sends the supplied diff to the backend. Registry checks disclose eligible package names. Optional external review sends selected redacted context. Pattern-based redaction can miss unfamiliar credential formats. Use Local Only when code must stay on the device.

## Request and output controls

- The API enforces a 1 MiB request body, a 200,000-character diff and at most 300 files. Schema validation rejects malformed requests. Per-IP analysis defaults to ten requests per minute. `TRUST_PROXY_HOPS` defaults to `0` so direct connections ignore `X-Forwarded-For` and use only the socket address. Only configure `TRUST_PROXY_HOPS > 0` when direct non-proxy ingress is blocked: set `1` for direct Cloud Run (`.run.app`, where Google Front End appends one client IP) or `2` behind a Google Cloud External Application Load Balancer / Serverless NEG (which appends `<CLIENT_IP>, <LOAD_BALANCER_IP>`).
- Registry names are validated and encoded for a fixed host. Lookups are bounded to 50 names, six concurrent requests, three seconds per request, four seconds per batch and 2 MiB per response. Failed lookups remain unknown. Transposition-aware lookalike matching (`Optimal String Alignment`) flags adjacent-character swaps such as `lodahs` against popular packages both online and offline.
- External review treats delimited diff content as untrusted data. It validates structured output, file and line references and suggested test paths. Redaction covers recognized secrets in review context and returned text. A shared 12-second budget bounds review and fallback. The default global budget is 30 generation attempts per minute per instance.
- The browser renders evidence and suggestions as text. Suggested patches and tests require human inspection. The score uses rule findings only. Prompt instructions, schema validation and scanning cannot guarantee correctness or prevent every injection.
- The server sets a content security policy, frame restrictions, no-sniff and referrer protections. API responses use no-store. Structured request logs contain metadata such as status, counts and elapsed time. Do not add diffs, request bodies or raw provider errors to logs.
- The container runs as the node user. Inject keys at runtime. Protect the environment and use a managed secret for deployment. Caches and rate limits are process-local and reset on restart.

## Synthetic examples

The risky sample builds credential-like strings and suspicious instructions for demonstration. Treat its findings as intentional. The offline scanner's ignore file lists sample, fixture, detector and detector-test directories. These are directory-wide exclusions for self-scans. Review changes inside those paths independently.

## Public import and remediation

Public import is rate-limited per instance. The server accepts canonical HTTPS pull request URLs, constructs a fixed API destination, refuses redirects, enforces error-state separation (`404`, `403`/rate-limited unavailable, `503`), and limits reads to six seconds, 200,000 characters and 300 files. Local Only hides remote import. Loading public code and sending it for review require separate actions. Candidate patches apply exclusively in browser memory after strict unified diff hunk-count validation. Generated tests, Markdown/JSON reports, PR comments, and SHA-pinned GitHub Actions CI templates (`permissions: contents: read`, `persist-credentials: false`) redact recognized secrets, display code/patches as text, and require human review.
