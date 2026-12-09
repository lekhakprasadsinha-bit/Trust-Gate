<!-- Built with Antigravity IDE -->

# Security and vulnerability reporting

Report a suspected vulnerability privately to the repository maintainer. Use private vulnerability reporting on the repository if enabled. Include the affected version, a minimal synthetic diff, the observed behavior and expected protection. Keep production code, credentials and personal data out of reports.

## Processing boundaries

Local Only runs the parser, detectors and scorer in browser memory. Online mode sends the supplied diff to the backend. Registry checks disclose eligible package names. Optional external review sends selected redacted context. Pattern-based redaction can miss unfamiliar credential formats. Use Local Only when code must stay on the device.

## Request and output controls

- The API enforces a 1 MiB request body, a 200,000-character diff and at most 300 files. Schema validation rejects malformed requests. Per-IP analysis defaults to ten requests per minute. `TRUST_PROXY_HOPS` defaults to `0` so direct connections ignore `X-Forwarded-For` and use only the socket address. The handler checks bytes while streaming and rejects invalid UTF-8. At limiter capacity, new addresses share an overflow bucket until capacity becomes available.
- Registry names are validated and encoded for a fixed host. Lookups are bounded to 50 names, six concurrent requests, three seconds per request, four seconds per batch and 2 MiB per response. Failed lookups remain unknown. Transposition-aware lookalike matching (`Optimal String Alignment`) flags adjacent-character swaps such as `lodahs` against popular packages both online and offline.
- External review treats delimited diff content as untrusted data. It validates structured output, file and line references and suggested test paths. Redaction covers recognized secrets in review context and returned text. A shared 12-second budget bounds review and fallback. The default global budget is 30 generation attempts per minute per instance.
- The browser renders evidence and suggestions as text with invisible and BiDi markers (`<U+XXXX>`) expanded safely in visible labels. Suggested patches and tests require human inspection. The score uses rule findings only. Prompt instructions, schema validation and scanning cannot guarantee correctness or prevent every injection.
- The server sets a content security policy, frame restrictions, no-sniff and referrer protections. API responses use no-store. Structured request logs contain metadata such as status, counts and elapsed time. Do not add diffs, request bodies or raw provider errors to logs.
- The container runs as the node user. Inject keys at runtime. Protect the environment and use a managed secret for deployment. Caches and rate limits are process-local and reset on restart.

## Synthetic examples

The risky sample builds credential-like strings and suspicious instructions for demonstration. Treat its findings as intentional. The offline scanner's ignore file lists sample, fixture, detector and detector-test directories. These are directory-wide exclusions for self-scans. Review changes inside those paths independently.

## Public import and remediation

Public import is rate-limited per instance. The server accepts canonical HTTPS pull request URLs, constructs a fixed API destination, refuses redirects, enforces error-state separation (`404`, `403`/rate-limited unavailable, `503`), and limits reads to six seconds, 200,000 characters and 300 files. Local Only hides remote import. Loading public code and sending it for review require separate actions. Candidate patches apply exclusively in browser memory after strict unified diff hunk-count validation. Generated tests, Markdown/JSON reports, PR comments, and SHA-pinned GitHub Actions CI templates (`permissions: contents: read`, `persist-credentials: false`) redact recognized secrets, display code/patches as text, and require human review.

## Deployment-specific client identity

Keep the default of zero trusted hops on a directly reachable Node server. On standard Vercel ingress, one trusted hop can use the client address Vercel supplies. An additional external proxy changes which client Vercel sees. On Cloud Run, verify the complete ingress path and block direct access around any trusted load balancer. Google's external Application Load Balancer appends the connecting client and forwarding-rule addresses. Two hops apply only when that pair is the final suffix delivered to the application. Invalid or oversized headers fall back to the socket address, or a shared unknown-client bucket if unavailable. Limits are per running instance. Scaling and restarts change the effective aggregate allowance. [Vercel request headers](https://vercel.com/docs/headers/request-headers) · [Google Cloud forwarding headers](https://cloud.google.com/load-balancing/docs/https#x-forwarded-for_header)

## Local security and accessibility verification

- Local Only browser checks monitor requests after initial asset loading, cookies, web storage and IndexedDB. The editor and candidate diff contain the submitted text in memory. Canceling stops pending browser work. An incoming cancellation signal also reaches the public import and advisory generation. Previously transmitted data cannot be recalled.
- Credential scanning examines the full added line before clipping its preview. Recognized URL passwords, credentials in report paths and credential-shaped registry names have regression coverage. Review context omits files with a recognized private-key delimiter in a diff hunk. Isolated key fragments without delimiters, unfamiliar tokens and secrets split across unrelated hunks can escape pattern recognition.
- Injection and SSRF controls cover fixed import destinations, denied redirects, strict output schemas, bounded requests, BiDi/control-character sanitization, and inert report rendering. Remediation text and finding blocks in checklist Markdown, PR comments, and SARIF outputs are escaped or placed in mention-safe code blocks. Candidate patches require exact in-memory matches and share sensitive-path restrictions (`safePath` rejecting traversal, DOS devices, Unicode line breaks, and `~`) with the reviewer. Logs contain structured request metadata. There are no user accounts or stored private reports in this architecture.
- Browser checks inspect accessible names and the accessibility tree, keyboard focus and disclosure states, clipboard success and failure, reduced motion, six viewports and text at twice the default size. The 320 CSS pixel viewport tests reflow equivalent to 400% of a 1280-pixel viewport. Native browser zoom, speech output with an assistive technology user, and the public deployment were outside the verified run.
- Sampled computed contrast ratios in Chrome were 17.06:1 for the page heading, 7.24:1 for the introduction, 5.48:1 for the analyze button, 14.48:1 for editor text, 6.80:1 for the block verdict and 3.74:1 for the primary focus outline against its panel.
- The root and browser manifests agree with their lockfile declarations. CI installs the locked browser dependencies with lifecycle scripts disabled. Advisory retrieval for both manifests returned a DNS error. Current vulnerability status remains unknown.

The command results and test transport are recorded in the [verification table](README.md#verified-engineering-metrics).
