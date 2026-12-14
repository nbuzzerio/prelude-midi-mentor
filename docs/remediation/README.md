# Prelude remediation roadmap

This is the accepted development planning baseline for **2.9.51**. Start here for the next assignment. The [ticket register](register.json) owns the order, dependencies, definitions, decision gates and implementation records. This page is its human-readable index. A proposed ticket or a high priority does not authorize coding, deployment or a change to musical policy.

<!-- BEGIN REGISTER VIEW -->

**Next assignment** · [R-120](#r-120) **Remember one preferred MIDI piano across Prelude**

One connected piano can expose several browser inputs. Daily Fundamentals and Scales & Technique could grade the silent port even while Free Play received notes.

**Acceptance** Reproduce on 2.9.51, then verify a silent first port and active second port through the provider in Daily, calibration and assessed Technique. Preserve Free Play, identity, evidence, clocks, locks and preference recovery.

<!-- END REGISTER VIEW -->

The [December 13 MIDI assignment and evidence](midi-piano.md) take precedence over the original queue. R-001 and remaining planned work stay paused.

## How to use this roadmap

1. Find the recommended ID in [register.json](register.json). Read the complete scope, non-goals, risks, automated acceptance, production browser cases, physical QA and owner gate. Check the prerequisite records before taking parallel work.
2. Use the [source cross-reference](source-cross-reference.md) and [original findings](canonical-findings.json) for the failing examples, controls and November history. The [source guide](sources.md) identifies the evidence packages. The roadmap and its integrity check work without them.
3. Check [outstanding decisions](owner-decisions.md) and update only the authorized work using the [maintenance guide](maintenance.md). Keep the implementation commit separate from the suggested commit message.

### Planning guides

| For this question | Read |
|---|---|
| Why this order, and what should the first correction include? | [Initial releases](release-roadmap.md) and the [R-001 brief](release-roadmap.md#r-001-assignment-brief) |
| What can be shared safely across practice modes? | [Architecture proposals](architecture-recommendations.md) and [musical boundaries](music-boundaries.md) |
| How should we protect and transfer existing evidence? | [A9 backup and recovery](backup-and-recovery-roadmap.md) |
| Which improvements depend on dataset size or device measurements? | [Performance evidence](performance-boundaries.md) |
| Which release checks are proposed? | [Verification proposal](release-verification-contract.md) and [current testing procedures](../TESTING.md) |
| When is a new learning feature ready? | [Product readiness](product-roadmap.md) and [longer-term direction](../ROADMAP.md) |

## Queue

Outside an explicit owner override, follow rank, including when it differs from priority or the numeric ID. P0 covers threatened evidence and irreversible actions. P1 covers serious correctness, durability and verification failures. P2 covers narrower cases, scaling, portability and access. P3 requires a workload, device or policy trigger. S, M and L indicate relative effort. A blank prerequisite column means no preceding ticket is required. Decision gates still apply.

<!-- BEGIN QUEUE -->

| Rank | Ticket | Priority / effort | Status | Requires |
|---:|---|---|---|---|
| 1 | <a id="r-001"></a>**R-001** Protect Rolodex removal by confirmed contents | P0 / M | deferred |  |
| 2 | <a id="r-002"></a>**R-002** Invalidate Improv deletion when a take changes | P0 / M | planned |  |
| 3 | <a id="r-003"></a>**R-003** Synchronize the Rolodex quota rejection | P1 / S | integrated |  |
| 4 | <a id="r-004"></a>**R-004** Make Study controls independent of import order | P1 / S | integrated |  |
| 5 | <a id="r-005"></a>**R-005** Protect the closed Daily journal prefix | P0 / M | planned |  |
| 6 | <a id="r-006"></a>**R-006** Rescue the current Daily attempt before reopening | P0 / M | planned |  |
| 7 | <a id="r-007"></a>**R-007** Finalize Improv after retrying the last batch | P0 / S | planned |  |
| 8 | <a id="r-008"></a>**R-008** Reserve Improv capacity before accepting MIDI | P0 / M | planned | [R-007](#r-007) |
| 9 | <a id="r-009"></a>**R-009** Resolve score accidentals in musical time | P1 / M | planned |  |
| 10 | <a id="r-010"></a>**R-010** Advance Sequences once per accepted attack | P1 / M | planned |  |
| 11 | <a id="r-011"></a>**R-011** Block whole-library replacement during unreadable recovery | P0 / S | planned |  |
| 12 | <a id="r-012"></a>**R-012** Guarantee a reachable tonic in short Melody trials | P1 / S | planned |  |
| 13 | <a id="r-013"></a>**R-013** Check the chord deadline on each arrival | P1 / M | planned | [R-010](#r-010) |
| 14 | <a id="r-014"></a>**R-014** Enforce the Daily chord deadline | P1 / S | planned | [R-013](#r-013) |
| 15 | <a id="r-015"></a>**R-015** Keep Melody preparation outside the scored clock | P1 / M | planned |  |
| 16 | <a id="r-016"></a>**R-016** Continue Improv replay after an intended short release | P1 / M | planned |  |
| 17 | <a id="r-017"></a>**R-017** Fence Weekly Start retry against an expired lease | P1 / M | planned |  |
| 18 | <a id="r-018"></a>**R-018** Isolate bad pitch-first status rows | P1 / S | planned |  |
| 19 | <a id="r-021"></a>**R-021** Bind Rolodex confirmation to the latest file | P1 / S | planned |  |
| 20 | <a id="r-022"></a>**R-022** Protect pasted Weekly V2 text during file replacement | P1 / S | planned |  |
| 21 | <a id="r-023"></a>**R-023** Read Daily recovery sources independently | P1 / M | planned |  |
| 22 | <a id="r-019"></a>**R-019** Validate Improv enums before importing | P1 / S | planned |  |
| 23 | <a id="r-020"></a>**R-020** Bind restored Rolodex credit to its music | P1 / M | planned |  |
| 24 | <a id="r-024"></a>**R-024** Reconcile Technique preparation after a pedal edge | P1 / M | planned |  |
| 25 | <a id="r-025"></a>**R-025** Admit the exact Continuous downbeat | P1 / S | planned |  |
| 26 | <a id="r-026"></a>**R-026** Stop full Weekly history reads on checkpoint | P1 / M | planned |  |
| 27 | <a id="r-027"></a>**R-027** Preserve the Continuous checkpoint prefix | P1 / S | planned |  |
| 28 | <a id="r-028"></a>**R-028** Recover independent Staff Builder draft slots | P1 / M | planned |  |
| 29 | <a id="r-029"></a>**R-029** Keep passages accessible when acceptance is damaged | P1 / S | planned |  |
| 30 | <a id="r-030"></a>**R-030** Isolate unreadable Improv catalog entries | P1 / M | planned |  |
| 31 | <a id="r-067"></a>**R-067** Validate browser scenarios before launch | P1 / S | planned |  |
| 32 | <a id="r-068"></a>**R-068** Harden browser readiness and failure diagnostics | P1 / M | planned |  |
| 33 | <a id="r-069"></a>**R-069** Constrain discovery to maintained source roots | P1 / S | integrated |  |
| 34 | <a id="r-070"></a>**R-070** Pin the verification environment and worker policy | P1 / M | planned | [R-003](#r-003), [R-004](#r-004) |
| 35 | <a id="r-071"></a>**R-071** Codify native storage and double guarantees | P1 / M | planned |  |
| 36 | <a id="r-076"></a>**R-076** Separate hosted cold startup from ownership assertions | P1 / S | planned |  |
| 37 | <a id="r-077"></a>**R-077** Bind production acceptance to the deployable artifact | P1 / M | planned | [R-067](#r-067), [R-068](#r-068), [R-069](#r-069), [R-070](#r-070) |
| 38 | <a id="r-031"></a>**R-031** Freeze the Technique version-one interpreter | P1 / M | planned |  |
| 39 | <a id="r-032"></a>**R-032** Quarantine contradictory Technique assessments | P1 / M | planned | [R-031](#r-031) |
| 40 | <a id="r-033"></a>**R-033** Distinguish unavailable Technique history from empty | P1 / M | planned | [R-031](#r-031) |
| 41 | <a id="r-034"></a>**R-034** Report Technique recovery per identity | P1 / S | planned |  |
| 42 | <a id="r-035"></a>**R-035** Exit a permanent Weekly capacity refusal safely | P1 / M | planned |  |
| 43 | <a id="r-036"></a>**R-036** Expose microphone rearm after interrupted acquisition | P1 / S | planned |  |
| 44 | <a id="r-037"></a>**R-037** Keep simultaneous Improv pitches and initial marks visible | P1 / M | planned |  |
| 45 | <a id="r-038"></a>**R-038** Require acoustic evidence for completed targets | P1 / M | planned |  |
| 46 | <a id="r-039"></a>**R-039** Validate keyboard runs against frozen targets | P1 / M | planned |  |
| 47 | <a id="r-040"></a>**R-040** Contain malformed Continuous history summaries | P1 / S | planned |  |
| 48 | <a id="r-041"></a>**R-041** Reject sparse Weekly revisions before execution | P1 / S | planned |  |
| 49 | <a id="r-042"></a>**R-042** Check Weekly metrics against native outcomes | P1 / M | planned |  |
| 50 | <a id="r-044"></a>**R-044** Match Improv encoder and decoder budgets | P1 / M | planned |  |
| 51 | <a id="r-046"></a>**R-046** Checkpoint unsaved legacy presets separately | P1 / M | planned |  |
| 52 | <a id="r-049"></a>**R-049** Canonicalize Rolodex by event-local pitch IDs | P1 / M | planned |  |
| 53 | <a id="r-052"></a>**R-052** Expire overlap grace on full Sequence release | P1 / S | planned | [R-010](#r-010) |
| 54 | <a id="r-053"></a>**R-053** Track held input by source and channel | P1 / M | planned |  |
| 55 | <a id="r-093"></a>**R-093** Preflight Staff Builder import work | P1 / M | planned |  |
| 56 | <a id="r-104"></a>**R-104** Download the original unreadable library before repair | P1 / M | planned | [R-011](#r-011) |
| 57 | <a id="r-105"></a>**R-105** Preview and recover selected score siblings | P1 / M | planned | [R-104](#r-104) |
| 58 | <a id="r-072"></a>**R-072** Exercise delayed history and pending UI across commits | P1 / M | planned |  |
| 59 | <a id="r-073"></a>**R-073** Promote independent pitch and completion witnesses | P1 / M | planned |  |
| 60 | <a id="r-047"></a>**R-047** Version the historical Continuous projection | P2 / M | planned |  |
| 61 | <a id="r-048"></a>**R-048** Use collision-free note endpoint identity | P1 / M | planned | [R-047](#r-047) |
| 62 | <a id="r-043"></a>**R-043** Preserve Rolodex provenance on import as new | P2 / M | planned | [R-020](#r-020) |
| 63 | <a id="r-045"></a>**R-045** Latch Improv room recording overflow | P2 / S | planned |  |
| 64 | <a id="r-050"></a>**R-050** Index one Rolodex import snapshot | P2 / M | planned | [R-049](#r-049) |
| 65 | <a id="r-051"></a>**R-051** Reuse immutable Rolodex row summaries | P2 / M | planned |  |
| 66 | <a id="r-054"></a>**R-054** Compare pitch-first movement with the preceding gap | P2 / M | planned |  |
| 67 | <a id="r-055"></a>**R-055** Describe interval evidence by destination pitch | P2 / S | planned |  |
| 68 | <a id="r-056"></a>**R-056** Name Ear Training accuracy denominators | P2 / S | planned |  |
| 69 | <a id="r-057"></a>**R-057** Honor pedal resets across Improv pauses | P2 / M | planned |  |
| 70 | <a id="r-058"></a>**R-058** Carry key-duration uncertainty through pause | P2 / M | planned |  |
| 71 | <a id="r-059"></a>**R-059** Withhold arbitrary tonal rankings | P2 / S | planned |  |
| 72 | <a id="r-060"></a>**R-060** Guard microphone rate and low-note boundaries | P2 / M | planned |  |
| 73 | <a id="r-061"></a>**R-061** Handle infeasible short dynamic prescriptions | P2 / S | planned | [R-031](#r-031) |
| 74 | <a id="r-062"></a>**R-062** Display positive sub-50 ms Improv values | P2 / S | planned |  |
| 75 | <a id="r-063"></a>**R-063** Freeze Daily curriculum interpretation | P2 / M | planned |  |
| 76 | <a id="r-064"></a>**R-064** Pin acoustic run interpretation | P2 / M | planned |  |
| 77 | <a id="r-065"></a>**R-065** Skip unchanged Free Play staff engraving | P2 / S | planned | [R-053](#r-053) |
| 78 | <a id="r-066"></a>**R-066** Stop the idle Tuner watchdog | P2 / S | planned |  |
| 79 | <a id="r-074"></a>**R-074** Make Improv duplicate command attempts observable | P2 / S | planned |  |
| 80 | <a id="r-075"></a>**R-075** Restore file-local timer and storage ownership | P2 / S | planned |  |
| 81 | <a id="r-094"></a>**R-094** Make the virtual piano one keyboard focus stop | P2 / M | planned |  |
| 82 | <a id="r-095"></a>**R-095** Make narrow piano touch targets playable | P2 / M | planned | [R-094](#r-094) |
| 83 | <a id="r-096"></a>**R-096** Synchronize Mobile Play with browser exits | P2 / M | planned |  |
| 84 | <a id="r-098"></a>**R-098** Keep invalid tempo text editable | P2 / S | planned |  |
| 85 | <a id="r-099"></a>**R-099** Announce MIDI connection state changes | P2 / S | planned |  |
| 86 | <a id="r-100"></a>**R-100** Expose legacy Weekly validation issues | P2 / S | planned |  |
| 87 | <a id="r-102"></a>**R-102** Offer a previewable Weekly starter | P2 / M | planned | [R-041](#r-041) |
| 88 | <a id="r-103"></a>**R-103** Publish one owner-approved roadmap index | P2 / S | integrated |  |
| 89 | <a id="r-106"></a>**R-106** Define a bounded portable archive and independent verifier | P2 / M | planned |  |
| 90 | <a id="r-092"></a>**R-092** Segment large Improv backups with independent validation | P2 / L | planned | [R-044](#r-044), [R-106](#r-106) |
| 91 | <a id="r-107"></a>**R-107** Restore verified scores into an isolated workspace | P2 / M | planned | [R-028](#r-028), [R-105](#r-105), [R-106](#r-106) |
| 92 | <a id="r-108"></a>**R-108** Publish selected scores into an existing library safely | P2 / M | planned | [R-107](#r-107) |
| 93 | <a id="r-109"></a>**R-109** Archive legacy presets, curricula and separate drafts | P2 / M | planned | [R-046](#r-046), [R-108](#r-108) |
| 94 | <a id="r-110"></a>**R-110** Transfer Weekly revisions and current heads | P2 / M | planned | [R-041](#r-041), [R-108](#r-108) |
| 95 | <a id="r-111"></a>**R-111** Transfer Weekly attempt evidence against exact revisions | P2 / M | planned | [R-035](#r-035), [R-042](#r-042), [R-110](#r-110) |
| 96 | <a id="r-112"></a>**R-112** Transfer pitch-first and acoustic run records | P2 / M | planned | [R-018](#r-018), [R-038](#r-038), [R-039](#r-039), [R-064](#r-064), [R-108](#r-108) |
| 97 | <a id="r-113"></a>**R-113** Transfer Continuous attempts without requalification | P2 / M | planned | [R-027](#r-027), [R-040](#r-040), [R-047](#r-047), [R-108](#r-108) |
| 98 | <a id="r-114"></a>**R-114** Restore Rolodex links with explicit source identity | P2 / M | planned | [R-043](#r-043), [R-049](#r-049), [R-113](#r-113) |
| 99 | <a id="r-115"></a>**R-115** Transfer Daily sessions and divergent recovery branches | P2 / M | planned | [R-005](#r-005), [R-006](#r-006), [R-023](#r-023), [R-063](#r-063), [R-108](#r-108) |
| 100 | <a id="r-116"></a>**R-116** Transfer Technique performances and pending copies | P2 / M | planned | [R-032](#r-032), [R-033](#r-033), [R-034](#r-034), [R-108](#r-108) |
| 101 | <a id="r-117"></a>**R-117** Add Improv collections to the installation archive | P2 / M | planned | [R-019](#r-019), [R-030](#r-030), [R-092](#r-092), [R-108](#r-108) |
| 102 | <a id="r-078"></a>**R-078** Separate active Daily writes from completed attempts | P2 / L | planned | [R-005](#r-005), [R-023](#r-023), [R-063](#r-063) |
| 103 | <a id="r-080"></a>**R-080** Persist only the changed score and draft | P2 / L | planned | [R-011](#r-011), [R-028](#r-028), [R-104](#r-104) |
| 104 | <a id="r-081"></a>**R-081** Bound the Improv review load and Insights copy | P2 / L | planned |  |
| 105 | <a id="r-082"></a>**R-082** Prepare Improv replay projections cooperatively | P2 / M | planned | [R-057](#r-057), [R-058](#r-058) |
| 106 | <a id="r-083"></a>**R-083** Reduce live Technique chart and indicator cost | P2 / M | planned |  |
| 107 | <a id="r-084"></a>**R-084** Stage offscreen Study systems behind the first visible score | P2 / M | planned | [R-009](#r-009) |
| 108 | <a id="r-085"></a>**R-085** Release a stopped replay journal on selection change | P2 / S | planned |  |
| 109 | <a id="r-088"></a>**R-088** Reuse Piece Library validity for unchanged scores | P2 / M | planned |  |
| 110 | <a id="r-079"></a>**R-079** Bound Daily closing copies by a proven base | P2 / M | planned | [R-005](#r-005), [R-006](#r-006), [R-023](#r-023), [R-078](#r-078) |
| 111 | <a id="r-086"></a>**R-086** Reuse alignment only on unchanged attack prefixes | P3 / M | planned | [R-083](#r-083) |
| 112 | <a id="r-087"></a>**R-087** Page Daily history independently of storage format | P3 / M | planned |  |
| 113 | <a id="r-089"></a>**R-089** Reuse unchanged pitch-first recovery selections | P3 / M | planned | [R-018](#r-018) |
| 114 | <a id="r-090"></a>**R-090** Track legacy dirty edits without full-library comparison | P3 / M | planned |  |
| 115 | <a id="r-091"></a>**R-091** Process large Technique pending queues cooperatively | P3 / M | planned | [R-034](#r-034) |
| 116 | <a id="r-097"></a>**R-097** Keep update prompts clear of active work | P3 / S | planned |  |
| 117 | <a id="r-101"></a>**R-101** Offer guarded browser navigation after a route decision | P3 / L | planned |  |
| 118 | <a id="r-118"></a>**R-118** Offer a safe settings subset on restore | P3 / S | planned | [R-108](#r-108) |
| 119 | <a id="r-119"></a>**R-119** Verify whole-installation coverage and interrupted restore | P2 / L | planned | [R-109](#r-109), [R-111](#r-111), [R-112](#r-112), [R-114](#r-114), [R-115](#r-115), [R-116](#r-116), [R-117](#r-117), [R-118](#r-118) |
| 120 | <a id="r-120"></a>**R-120** Remember one preferred MIDI piano across Prelude | P1 / M | in_review |  |

<!-- END QUEUE -->
