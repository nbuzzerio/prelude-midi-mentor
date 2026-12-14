# Maintaining the canonical roadmap

[Current assignment and queue](README.md) · [Register](register.json) · [Source findings](canonical-findings.json) · [Decision gates](owner-decisions.md)

## One record per ticket

The register has schema version 1. Each entry in `tickets` retains the accepted planning definition at its original rank. The sibling `implementation` block within each ticket records what has happened. `nextTicket` names one recommended assignment, or is null when no assignment has been selected. It does not grant permission. Always consult the owner's current instructions.

Read a single ticket from the repository root with the following command. Replace the ID as needed.

~~~sh
node -p "JSON.stringify(require('./docs/remediation/register.json').tickets.find(t => t.id === 'R-001'), null, 2)"
~~~

| Field | Maintenance rule |
|---|---|
| `id`, `rank`, `priority`, `dependencies`, `sources` | Preserve stable identity, accepted order, hard prerequisites and all source links. Several tickets can use the same source. One ticket has one implementation record. |
| `scope`, `nonGoals`, `ownerGate` and acceptance fields | Preserve the complete approved brief. A conditional experiment stays conditional. Consult `additionalFixtures`, `productionBrowser` and `physicalQA` as well as `automatedAcceptance`. |
| `commit` | Original suggested message. Keep it even when the final title differs. |
| `implementation.status` | Use `planned` until authorized work starts, then `in_progress`, `in_review`, `integrated` and, where applicable, `released`. Use `blocked` for a named obstacle, `deferred` for a deliberate hold and `superseded` for an explicitly approved replacement. Record why in the log. |
| `implementation.commit` | Full, verified Git commit ID on the owner’s integration branch, initially null. A candidate diff, branch name or proposed subject cannot fill this field. Use the final integrating commit and list additional commits in evidence when needed. |
| `implementation.release` | Actual released version as a string, initially null. A planned version or a package bump alone cannot fill this field. Documentation work can remain integrated with no release. |
| `implementation.verification` | Append dated objects with `date` (YYYY-MM-DD), `check`, `result` and `evidence`. Results are `passed`, `failed`, `deferred` or `not_applicable`. Use a durable evidence reference and a reason for any exception. |

### Handoff cycle

1. Confirm scope and owner decisions. Read each prerequisite's record. For a normal dependency, require verified integration or release. Document an approved supersession explicitly before treating a replacement as sufficient. Keep the saved 2.9.51 findings and November status as history.
2. Promote the relevant failure case to the owning maintained regression as part of an authorized correction. Capture a failing predecessor and working control where feasible. Record the command, baseline and candidate identity, exact file and test counts, exits, scenario IDs, relevant observations and remaining limitations. Link the accepted review, full verification, affected browser and physical evidence separately. Preserve adverse results. Use paths to small tracked records or a named external package, member path and digest for bulky data. Never copy profiles, private history or credentials into Git.
3. At handoff use `in_review`. Leave unknown commit and release fields null. After owner integration, verify the final SHA against Git history and add it in the next authorized documentation update. A commit cannot reliably record its own final hash. When release is confirmed, record the actual version and release proof. Never infer acceptance from elapsed time or a green suite.
4. Reconsider `nextTicket` when the current assignment is accepted, blocked or deferred. Select an eligible record using rank and current evidence. Preserve the reason for any departure in the log. Refresh the view and run the checks below. Keep existing testing, architecture and release rules authoritative until they are explicitly changed.

## Decision and supersession log

| Date | Scope | Decision and evidence | Effect |
|---|---|---|---|
| 2026-12-12 | D4, R-103 | The owner accepted the four audits and consolidation as the planning baseline and requested tracked preservation. See [source receipts](sources.md#promotion-checks). | Documentation publication is in review. R-001 remains the next implementation. Architectural proposals, educational choices and release actions remain open. |
| 2026-12-13 | R-103, R-069, R-003, R-004 | [Git reconciliation](midi-piano.md#integration-history) records the four integrating hashes and their limits. | Integrated. No release inferred. |
| 2026-12-13 | MIDI-001, R-120, R-001 | Following physical Chromebook QA the owner approved [application-wide MIDI selection](midi-piano.md). This expands the audit’s proposed two-mode scope. | R-120 takes precedence over rank. R-001 and the remaining queue stay paused pending owner direction. |

The original 119 definitions and the December 12 ledger remain pinned independently. The checker also pins the additional source and definition for the owner-approved December 13 amendment.

Append a dated row for future changes. Identify the approving owner decision, affected IDs, linked evidence, what was superseded and its replacement. Record an accepted product or architectural rule in [DECISIONS.md](../DECISIONS.md) when appropriate. Do not overwrite historical findings. For a future scope or queue revision, preserve the original snapshot and its hashes, append new stable IDs or versioned amendments and update the checker explicitly in that reviewed change. Never renumber earlier tickets or silently refresh the baseline digest to make an edit pass.

## Refresh and validate

The JavaScript below uses Node's standard library only. From the repository root, copy the code block to a temporary local file outside the tracked tree, for example `.dev/roadmap-check.cjs`. Run `node .dev/roadmap-check.cjs` to validate or add `--write` to refresh only the two marked areas in [README.md](README.md). Run again without the flag after refreshing. The check reads only tracked documentation. It enforces the accepted baseline and detects changes to definitions, dispositions, reciprocal links, dependencies and the displayed order. It cannot establish that a human decision or verification claim is truthful. Inspect the cited evidence too.

~~~js
const fs = require('node:fs')
const crypto = require('node:crypto')
const assert = require('node:assert/strict')
const dir = 'docs/remediation/'
const text = path => fs.readFileSync(path, 'utf8').replace(/\r\n/g, '\n')
const read = name => JSON.parse(text(dir + name))
const hash = x => crypto.createHash('sha256').update(JSON.stringify(x, null, 2) + '\n').digest('hex')
const {schemaVersion, baseline, nextTicket, tickets, additionalSources} = read('register.json')
const ledger = read(baseline.findings)
const sources = [...ledger.findings, ...ledger.november, ...additionalSources]
const index = rows => new Map(rows.map(row => [row.id, row]))
const source = index(sources), byId = index(tickets)
const definitions = tickets.map(({implementation, ...definition}) => definition)
assert.equal(schemaVersion, 1)
assert.equal(ledger.revision, baseline.revision)
assert.equal(hash(definitions.slice(0, 119)), baseline.definitionsSHA256)
assert.equal(hash([additionalSources, definitions.slice(119)]), '9dbceec04df7afcfc4f5912819fed0c680f1e65a3ed37ab3834807aa9fb89291')
assert.equal(hash(ledger), baseline.findingsSHA256)
assert.equal(ledger.findings.length, 110)
assert.equal(ledger.november.length, 43)
assert.equal(source.size, sources.length)
assert.equal(byId.size, 120)
assert.equal(tickets.length, byId.size)
for (const row of sources) {
  assert(row.disposition && row.rationale)
  const ids = tickets.filter(t => t.sources.includes(row.id)).map(t => t.id)
  assert.deepEqual(ids, row.tickets ?? row.linkedTickets)
  for (const id of row.duplicateOf || []) assert(source.has(id))
  if (row.regressionMapping) assert(source.has(row.regressionMapping))
}
for (const row of ledger.november) {
  const [path, line] = row.source.split(':')
  assert.equal(text(path).split('\n')[Number(line)-1], '### ' + row.id + ' \u2014 ' + row.title)
}
const done = new Set(), visiting = new Set()
function visit(id) {
  assert(byId.has(id) && !visiting.has(id), 'Missing or cyclic ' + id)
  if (done.has(id)) return
  visiting.add(id)
  for (const dep of byId.get(id).dependencies) visit(dep)
  visiting.delete(id)
  done.add(id)
}
const states = ['planned', 'in_progress', 'in_review', 'blocked', 'deferred', 'superseded', 'integrated', 'released']
const results = ['passed', 'failed', 'deferred', 'not_applicable']
const integrated = t => ['integrated','released'].includes(t.implementation.status)
for (const [i, t] of tickets.entries()) {
  visit(t.id)
  assert.equal(t.rank, i + 1)
  assert(t.dependencies.every(id => byId.get(id).rank < t.rank))
  assert(t.sources.every(id => source.has(id)))
  const m = t.implementation
  assert(states.includes(m.status) && Array.isArray(m.verification))
  assert(integrated(t) ? /^[a-f0-9]{40}$/.test(m.commit) : m.commit === null)
  assert(m.status === 'released' ? typeof m.release === 'string' && m.release.trim() : m.release === null)
  for (const v of m.verification) {
    assert(/^\d{4}-\d{2}-\d{2}$/.test(v.date) && v.check.trim() && results.includes(v.result) && v.evidence.trim())
  }
  if (integrated(t)) assert(m.verification.some(v => v.result === 'passed'))
}
const next = byId.get(nextTicket)
if (nextTicket !== null) {
  assert(next && ['planned','in_progress','in_review'].includes(next.implementation.status))
  assert(next.dependencies.every(id => integrated(byId.get(id))))
}
const ref = id => '[' + id + '](#' + id.toLowerCase() + ')'
const lead = next ? '**Next assignment** \u00b7 ' + ref(next.id) + ' **' + next.title + '**\n\n' +
  next.rationale + '\n\n**Acceptance** ' + next.automatedAcceptance : 'No assignment selected.'
const queue = ['| Rank | Ticket | Priority / effort | Status | Requires |', '|---:|---|---|---|---|']
for (const t of tickets) {
  const name = '<a id="' + t.id.toLowerCase() + '"></a>**' + t.id + '** ' + t.title
  queue.push('| ' + [t.rank, name, t.priority + ' / ' + t.effort, t.implementation.status, t.dependencies.map(ref).join(', ')].join(' | ') + ' |')
}
const file = dir + 'README.md'
let out = text(file)
for (const [tag, body] of [['REGISTER VIEW', lead], ['QUEUE', queue.join('\n')]]) {
  const start = '<!-- BEGIN ' + tag + ' -->', end = '<!-- END ' + tag + ' -->'
  const left = out.split(start), right = out.split(end)
  assert(left.length === 2 && right.length === 2 && out.indexOf(start) < out.indexOf(end))
  out = left[0] + start + '\n\n' + body + '\n\n' + end + right[1]
}
if (process.argv.includes('--write')) fs.writeFileSync(file, out)
assert(out === text(file), 'Refresh README.md with --write')
console.log('Verified', done.size, 'tickets and', source.size, 'source records. Next', nextTicket)
~~~
