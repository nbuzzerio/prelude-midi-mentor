# Decisions and field validation

The owner accepted the roadmap as a planning baseline. The defaults below remain proposals. See the [decision log](maintenance.md#decision-and-supersession-log) before changing behavior.

## Before the affected change

| Decision | Recommendation and trigger | Work independent of the answer |
|---|---|---|
| Destructive consent, DI-001/002/008 | Bind removal to the reviewed contents, including a collection's child revisions and lifecycle. Require a fresh decision on any material change. Never offer a damaged-library reset as the sole escape. Decide separately if a destructive command may return after verified rescue. | R-001, R-002 and R-011 can use the conservative guard. No new destructive authority needed. |
| Chord expiry and timestamps, MC-004/005/006/011/016/022, A10 | Define exact 225 ms equality and the clock that governs each collector. Recommend admitting equality if the response window is inclusive, rejecting strictly later arrivals independent of timeout order, with one consistent clock precision. Specify tie delivery before coding. Do not backdate late delivery on an unreliable source. Preserve Melody's exclusive end, the Continuous policy except numerical roundoff and unproven timing, and Technique's −50 ms boundary. Define whether pedal command edges belong to one attachment or the aggregate. | Fix R-010. Collect paired source, receipt and audio traces without changing practice policy. A delayed prep hit cannot earn precise credit under either decision. |
| Old results, DI-012/013/020/034–036 and MC-027 | Preserve interpreters for records that still exist. Show unverified and unsupported states separately. Historical import should remain uncredited unless verified equivalence, provenance and explicit permission support live qualification. Keep historical and recomputed results distinct. | Freeze v1 fixtures and original configuration before changing score formulas. No retroactive rewrite. |
| Short dynamics, MC-021 | Prefer gating an infeasible six-level goal with an explanation. An endpoint-preserving short goal is a separate approved version. Keep old targets readable. Do not widen tolerance. | R-031 can proceed. Preserve musical material and fingering. |
| A9 storage, DI-015/018/037/038 | Approve local scope, attachment privacy, typed raw representation, part and staging limits measured on target devices, conflict defaults, writer fencing, and whether an imported branch may become active. Treat portable archives as sensitive local data. Decide separately on protection for files at rest. | Rescue, inspection and integrity checks come first. A9 does not authorize cloud sync, deletion, automatic merge or an increased retention cap. |
| Capacity and upgrade | Decide ordinary score budgets R-093 after measuring, continue raw rescue for older large inputs. Approve R-078–080 migration, rollback, old-client blocking and manual retirement only after coexistence rehearsal. | Keep recoverable branches, acknowledge exact durable writes and expose capacity refusal. |
| CI and promotion, D1–3 | Approve a supported exact tool pair, provisional four-worker pool, artifact retention through rollback, trusted receipt authority and an owner-controlled deployment gate. Preserve failing diagnostics. | Repair fixtures and maintain selection evidence without changing external services. |
| UX, teaching and product | Choose touch range and fullscreen policy for U6/U7, verify obstruction for U8, define protected departures for U11, approve starter for U13, audience and comparison for Guided Studies, assignment consent and any F3B continuation. | Keyboard navigation, narrow reproductions and fixed material review can be scoped separately. |
| Documentation and milestones, D4 | The owner authorized publication of this planning baseline. Product versions and any future 3.0 milestone remain separate decisions. | Keep R-103 in review until the documentation is accepted. |

## Ten records without a current implementation ticket

These records are deliberately retained. A new decision or measurement can open a future ticket linked to the original ID. No pending hardware experiment is counted as a confirmed product defect.

| Source | Observed boundary | Evidence needed to proceed |
|---|---|---|
| MC-025 | C D E F G A C admits endpoints 6, 7 and 8, then a B can revise 8 to 7. A long Crawl can jump ten positions. Independent small alignment checks passed. | Trial provisional versus confirmed traversal language with players. Preserve ambiguity and natural realignment. Never treat unheard notes as correct. |
| MC-026 | A punctual return after an interruption can still receive a pace warning. | Show teachers a 1,500 ms gap followed by a correct beat. Decide how to distinguish current lateness from continuity and recovery. |
| MC-028 | Synthetic tones cannot resolve acoustic harmonic ambiguity or boundary behavior. | Real instrument, microphone and rate matrix with reference pitches and observed note changes. Keep R-060 synthetic edge cases separate. |
| MC-029 | Mirrored and transposed crawls and other unnumbered patterns lack verified guidance. | Keep missing fingering absent. Require teacher review of each variant, reach and joining thumb before adding digits. Preserve the exact owner-approved right-hand C major pattern and verified scales and arpeggios. |
| MC-030 | Velocity and physical key duration differ from perceived loudness and sounding duration under pedal. | Pair calibrated velocities, note-off, repeat, CC64 and audible result on an actual piano. No new threshold from software fixtures. |
| MC-031 | A bounded easy leap can be a tritone. A root-position recognition drill can move voices a long way. | Decide interval vocabulary and whether economical voice leading is the teaching objective separately. R-012 can fix the throw without redefining either. |
| PERF-019 | Ear prompt callback delay under contention is measured. Acoustic onset is unresolved. | Capture paired audio onset and timer trace under normal device load before proposing a new scheduler. |
| PERF-020 | Embedded fonts dominate the remaining VexFlow bytes. E1 already split feature loading. | Require a comparative improvement in useful first notation with offline glyph, print and ownership parity. A build warning is insufficient. |
| PERF-022 | November E3 lacks proof of an editor lookup bottleneck. | Measure a representative editor trace on actual constrained hardware before adding caches. |
| PERF-023 | The tested nine-exercise Weekly revision selection stayed bounded. | Keep as a negative control. Revisit if a larger representative selection regresses. R-026 concerns successive checkpoint reads. |

Also retain D5's bundled offline samples pending an audible, size and compatibility comparison, U10's screen-reader review without revealing hidden answers, and actual Chromebook, touchscreen, piano, violin and ocarina checks. The [release contract](release-verification-contract.md) batches these by changed behavior. The [music appendix](music-boundaries.md) preserves examples and the [performance appendix](performance-boundaries.md) supplies comparison workloads.
