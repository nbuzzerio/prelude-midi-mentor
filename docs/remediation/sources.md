# Source provenance

The owner accepted the four audits and the consolidated roadmap as Prelude's planning baseline on 2026-12-12. The audited tree is **2.9.51**, commit `4c7b94af7166976df5a7040abfe972faa4920e52`. Planning acceptance carries no approval to change code, thresholds, fingering, backup formats, CI or release behavior.

[Register](register.json) · [All dispositions](source-cross-reference.md) · [Full original records](canonical-findings.json) · [Current queue](README.md)

## Using the evidence

The authoritative consolidation is `Prelude-2.9.51-consolidated-roadmap.zip` in `.dev/audits/consolidated-roadmap-2.9.51/`. SHA-256 is `507b363d18da45356f569998ef168bf51448180ac79866e472e7a851c5b9cafd`. The register's `baseline.packages` lists all five archive names, directory names, ZIP hashes and manifest hashes. They are evidence locators. The durable documentation works on its own.

With local evidence available, resolve each cited member beneath `.dev/audits/<directory>/` or inside that directory's verified ZIP. Compare the exact archive bytes and `manifest.json` to the two recorded hashes, then verify the member against the manifest before use. Directory names, source-line ranges, run IDs and original commands inside the JSON refer to the baseline. Retain the original artifacts outside Git, including their checksum files. Do not commit screenshots, profiles, generated benchmarks, temporary scripts or archive files. Resolve a missing package by its digest before claiming to have reproduced a measurement.

The register preserves every original ticket field. Only `implementation` is added to each ticket. The findings file preserves the original structured ledger, including original citations, audit severities, dispositions, duplicate relationships, TEST escape mappings and the November ledger. Historical references may name source files that have since moved. Two Technique paths in MC-025 and MC-029 use the original doubled extension. Consult the [music guide](music-boundaries.md) for the actual source locations.

## MC

[31 musical findings](source-cross-reference.md#mc) come from `musical-correctness-2.9.51`. See `findings.md`, `verification-evidence.md` and `prioritized-remediation.md` there for independent musical expectations, notation and assessment witnesses. Physical checks and teaching choices are listed in [open decisions](owner-decisions.md).

## DI

[38 integrity findings](source-cross-reference.md#di) come from `data-integrity-2.9.51`. Its transfer and migration matrices, preservation fixtures and fault experiments supply the [backup proposal](backup-and-recovery-roadmap.md). Injection demonstrates consequences under stated conditions. It cannot establish how frequently those conditions occur.

## PERF

[25 performance findings](source-cross-reference.md#perf) come from `performance-2.9.51`. The [performance guide](performance-boundaries.md) distinguishes ordinary workflows, modeled archive sizes, throttled browser observations and unverified hardware behavior.

## TEST

[16 verification findings](source-cross-reference.md#test) come from `testing-reliability-2.9.51`. Its `escape-analysis.json` maps the 94 preceding findings to verification boundaries. A TEST link can inform an existing correction without creating another product ticket.

## November

Read the original [application audit](../audits/2026-11-06-application-audit.md), [UX audit](../audits/2026-11-06-ux-ui-audit.md), [prioritized backlog](../audits/2026-11-06-prioritized-backlog.md) and [recovery checkpoint](../audits/2026-11-24-persistence-recovery.md) as historical documents. The [November ledger](source-cross-reference.md#november-ledger) preserves 43 IDs. For the intervening history, use `git log --reverse --oneline bcd9bb8^..4c7b94a` with the revision range quoted if the shell requires it. A linked delivered item is a regression control. Only the current register records subsequent implementation status.

## Promotion checks

On 2026-12-12 the original consolidation ZIP, 32 payloads and manifest were verified. The four earlier audit archives contained 748 verified payloads plus their manifests. Their existing detached checksum files were also preserved. The comparison covers package members, not unmanifested scratch environments.

* The 119 definitions match `tickets.json` after excluding only each added implementation record. The source SHA-256 is `eca4ccc2e47ee1340206d1d24d24184dfa45ae80b353e77f6770ab959a8e2f4b`.
* The unchanged `canonical-findings.json` has SHA-256 `329ed7caf24b3253e9b53e5126d4e90332cf72afad8d2a74fb6f36a408e1d102`. For a checkout using CRLF, the [maintenance check](maintenance.md#refresh-and-validate) compares the parsed JSON serialized in original key order with two spaces, LF and one final newline. Package digests always refer to exact bytes.
* All 110 dispositions and 43 November entries are retained. The 149 newer source links and 94 November links are reciprocal. The 100 findings with ticket links and ten with [explicit other dispositions](owner-decisions.md#ten-records-without-a-current-implementation-ticket) exhaust the modern ledger.
* All 119 vertices and 84 prerequisite edges resolve. The graph is acyclic and every prerequisite precedes its dependent in the accepted order. R-001 is first. The documentation candidate records R-103 in review. No integrating commit, version or release was inferred.

These are documentation checks. They do not rerun the audit experiments, application tests or hardware QA.
