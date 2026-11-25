# Retained persistence implementation recovery — 24 November 2026

Recovery destination: original Prelude checkout, `master`, baseline `c790d04f969092a9ba945187c1a3da451920c9bb`, version **2.9.25 → 2.9.26**. The owner authorized selective recovery and focused repairs, not implementation of the entire earlier pathway. All changes remain unstaged; the owner controls Git integration and release.

## Retained worktree findings

Git worktree discovery and branch reflogs identified these exact checkouts:

| Pathway | Checkout under `C:/Users/nickb/AppData/Local/Salinae/worktrees/` | Branch | Creation baseline and current HEAD | Retained work |
| --- | --- | --- | --- | --- |
| Original `3cc116f0-7337-47e5-8222-de082eebb49a` | `prelude-073820d1-3cb` | `salinae/prelude-073820d1-3cb` | `de58d61b8d449f2be8291478d0c7b00976dae9b5` | Clean; no branch commits beyond creation, staged changes, unstaged changes, or untracked files |
| Retry `288c9c84-f832-40aa-a83a-1576b0972cd9` | `prelude-c38f3826-591` | `salinae/prelude-c38f3826-591` | `c790d04f969092a9ba945187c1a3da451920c9bb` | Ten unstaged tracked files; no branch commits beyond creation, staged changes, or untracked files |

Retry worktree ID: `c38f3826-5917-4cd8-abd4-ad0e1de5fccc`. The ten retained files comprise three product-source files, package metadata, three test files, and three documentation files. There were no untracked source files to salvage. The earlier seven-file description was incomplete relative to the retained checkout.

Master was clean on entry. Its only commit after the original baseline is `c790d04`, correcting `AGENTS.md` for owner-authorized Sotré implementation. Retry already starts at that commit. Existing library search and weekly import-draft fixes are therefore preserved without a merge. No retained branch was merged, staged, reset, switched, committed, or modified. Ignored retry `.dev` contained the two exporter scripts, not historical verification logs; the precise sequence of old repair commands cannot be reconstructed from that checkout.

## Recovered behavior and limits

The recovered Ticket 1 implementation addresses audit **A2** in [the application audit](2026-11-06-application-audit.md):

- A failed save no longer deletes an older terminal run and retries destructively. Failure rejects and leaves the previous committed history/checkpoint available.
- Successful terminal saves apply the existing eight-terminal-run retention policy in the same IndexedDB transaction as the new record. Request, retention-delete, or commit failure rolls back both changes. Active, corrupt, and unsupported records are not retention candidates.
- A terminal record that would itself fall outside retention is rejected rather than acknowledged and immediately removed.
- Restart Piece first commits its replacement checkpoint. Only afterward may the previous active run become ended-incomplete. Failed or interrupted replacement saves retain the previous resumable checkpoint and its evidence.

Record schemas, database version, musical behavior, input ownership, and separate feature state machines remain unchanged. Existing in-memory practice, unsaved warnings, completed-save acknowledgment, reports, and unload protection remain in place. Production retention now belongs to the IndexedDB transaction; the write coordinator only serializes/coalesces operations.

No substantive retained implementation was discarded. The destructive-retry assertions were replaced with preservation/rollback assertions because that policy is the defect being corrected; normal retention, ordering, coalescing, corrupt-record preservation, and explicit discard coverage remain. The unpublished announcement date is corrected to this recovery date. Historical audit findings remain historical; this record describes their current status.

Audit **A3** remains outstanding: the store still ignores equal/lower revisions without proving content equality or writer ownership, and a stale higher revision can replace terminal evidence. The recovered lifecycle ordering does not establish multi-tab safety. Audit **A4** also remains outstanding: Staff Builder and legacy preset libraries still save captured whole-library snapshots; delayed Staff Builder file imports can use stale state. Neither objective is claimed complete by the announcement.

| Original objective | Current status |
| --- | --- |
| Prevent history loss when saves fail | Completed in the recovered pitch-first run path: non-destructive failure, atomic retention, and restart fallback; automated validation below |
| Prevent competing asynchronous writes from overwriting saved work | Partial: existing per-instance serialization/coalescing and recovered restart ordering are retained; independent writers still lack ownership/content conflict protection (A3) |
| Prevent stale library edits or saves from overwriting newer changes | Outstanding for Staff Builder and legacy presets, including delayed Staff Builder imports (A4); earlier weekly import-draft fixes remain intact but do not solve these libraries |

## Dependency findings and preparation

There is no exact repository Node/pnpm pin or `packageManager` field. `engines.node` allows `>=22.12.0`; CI selects Node 22 and pnpm 10. This session uses Node **24.18.0** and pnpm **11.9.0**. Pnpm 11.9.0's installed launcher requires Node >=22.13.0, so the repository's minimum alone is insufficient when choosing that pnpm version.

The lockfile is version 9 and contains dependency specifiers/resolutions, not the root application version. Changing only the application version requires no lockfile rewrite. Installed pnpm workspace state separately records absolute checkout paths, project names/versions, and install settings. Copying modules between worktrees or bumping the package version can invalidate that state without changing the dependency graph.

Observed metadata: master records package 2.9.25 and omits `enableGlobalVirtualStore`; retry records 2.9.26 and explicitly stores `enableGlobalVirtualStore: false`. Pnpm's installed implementation compares these setting values literally and treats project path/version differences as changed workspace structure. It defaults an unspecified virtual-store setting to false under CI. A read-only dependency preflight in master, with `CI=true` and dependency checking set to `error`, reproduced `ERR_PNPM_VERIFY_DEPS_BEFORE_RUN: The value of the enableGlobalVirtualStore setting has changed`, exit 1, before TypeScript ran. This corroborates the reported metadata failure; it is not an application-test failure or evidence that the lockfile needs upgrading.

The focused compatibility change explicitly selects a local virtual store and disables pnpm's implicit pre-script dependency installation in `pnpm-workspace.yaml`. Dependency preparation remains an explicit step. It does not remove lint, type checking, tests, production build, or frozen-lockfile validation. Existing installed modules can execute the complete suite without a reinstall; no dependency upgrades, lockfile changes, global configuration changes, or network access are needed for this recovery.

For future Sotré worktrees:

1. Use the same supported Node/pnpm pair for preparation and execution. The pair tested here is 24.18.0/11.9.0; CI's different pair is not certified by this Windows run. Exact project/CI pinning should be a deliberate follow-up, not inferred from this recovery.
2. Install dependencies in the actual worktree after package/dependency edits: `pnpm install --frozen-lockfile`. Do not copy absolute-path-sensitive modules metadata from another checkout. Prefer `--offline` with a complete approved cache; missing cache packages require permitted registry access, not a lockfile rewrite. Use process-local `HUSKY=0` for automated preparation so the prepare hook does not install Git hooks.
3. Set process-local `CI=true`, `TZ=UTC`, and disable the update notifier for deterministic noninteractive verification. In restricted/offline validation, also set `npm_config_offline=true`. The workspace configuration separates scripts from installation; no dependency-check override is needed for ordinary `pnpm verify` after this change.
4. Run `pnpm verify`; capture the native exit code and exact test-file/test totals. `check-types` is the repository's actual type-check script name. Prepare dependencies again if dependency declarations change; disabling implicit installation is not a substitute for installing the declared graph.
5. Keep one agreed package patch bump across a pathway destined for one final product commit. Version 2.9.26 belongs to this recovery; a later product-code commit normally proposes 2.9.27. UI version continues to derive from `package.json`.

Corrected `AGENTS.md` already authorizes scoped Sotré implementation, repairs, and revisions without redundant approval. It remains unchanged. Sotré still needs its native permission handling, verification receipts, independent Astra review, and owner Human QA/integration. This interactive recovery does not constitute an independent Astra review. Routine local preparation/verification is owner-preapproved; network access, out-of-repository writes, destructive operations, and Git integration remain subject to their existing boundaries. Use command-scoped `git -c safe.directory=<exact checkout>` if the execution identity differs from the repository owner; do not change global trust configuration.

## Recommended next three-ticket pathway

| Ticket | Scope | Acceptance and decisions |
| --- | --- | --- |
| 1 | A3: protect pitch-first runs from competing writers | Define backward-compatible ownership and compare-and-swap behavior; reject differing equal revisions, preserve terminal evidence, and surface recoverable conflicts. Test two store instances, delayed saves, reload/resume, owner expiry/takeover, and terminal-versus-active races. Reuse continuous/weekly design lessons without merging their engines. |
| 2 | A4: protect Staff Builder saved pieces and delayed imports | Specify transactional per-record updates or explicit ownership with conflict recovery. Preserve legacy libraries, drafts, corruption guards, metadata, search/sort, and newer edits. Test two writers touching different/same pieces, stale rename/delete/save, and delayed import completion after newer edits or navigation. |
| 3 | A4: protect legacy practice presets and validate integrated persistence flows | Apply the established conflict policy within the preset feature; preserve import drafts and compatibility. Add real-browser two-tab/reload/failure acceptance across recovered runs and both library domains, then full verification and independent review. Explicitly scope any storage migration before implementation. |

These are recommendations, not changes implemented in this pass. Ownership/takeover UX and library storage/migration policy require substantive design decisions in their scoped plans. One final product-code commit across all three tickets should coordinate a single proposed version bump.

## Validation and handoff

| Validation | Result |
| --- | --- |
| Untouched master `pnpm verify`, before source recovery | Exit 0; **325 files / 4,866 tests passed**, lint, types, production build, and PWA generation passed |
| Focused recovery: run persistence, practice session component, app-update catalog, and App integration | Exit 0; **4 files / 182 tests passed** |
| Recovered candidate `pnpm verify`, with workspace configuration and no process-local dependency-check override | Exit 0; **325 files / 4,876 tests passed**, lint, types, production build, and PWA generation passed |

There are **ten additional tests** relative to the freshly executed master baseline, with no new test files. Focused counts are a subset of the full suite. No implementation defect or application-test failure was encountered in these runs. The deliberately reproduced dependency-preflight failure occurred before its type-check script executed and is classified separately from the passing application checks. Baseline and candidate both emit the existing acoustic-input cleanup-ref lint warning, jsdom Canvas/media diagnostics, and build plugin-timing/large-chunk notices; these are non-failing. Final PWA generation includes **36 precache entries / 8,182.32 KiB**.

Local evidence: `.dev/recovery-baseline-verify.log`, `.dev/recovery-dependency-preflight.log`, `.dev/recovery-focused.log`, and `.dev/recovery-final-verify.log`. Native completion exit codes were captured explicitly. `AGENTS.md`, `pnpm-lock.yaml`, dependency declarations, mandatory package scripts, and CI workflow remain unchanged. Retained checkout HEAD/status and SHA-256 hashes of every modified retry file were compared with the entry snapshot and matched after recovery.

Fake IndexedDB exercises serialized transactions, request errors, commit withholding, and rollback, but does not certify physical disk durability or browser quota behavior. No live user libraries are accessed by the regression suite. Real-browser quota/reload, installed-PWA, physical MIDI/audio, and assistive-technology QA remain owner acceptance work. Independent Astra review has not been performed in this interactive session.

The default `git diff --check` flagged the carriage returns on added lines in the two component files. `git ls-files --eol` confirms both files already have CRLF in the master index and working tree. Their format is preserved to avoid unrelated whole-file changes. The command-scoped CRLF-aware check passes (exit 0): `git -c core.whitespace=blank-at-eol,blank-at-eof,space-before-tab,cr-at-eol diff --check`. This retains the ordinary trailing-space, blank-at-EOF, and space-before-tab checks; no repository/global Git configuration was changed.

The final interactive handoff repeats that whitespace check, runs `git status --short`, and then regenerates the repository-local noninteractive CxR artifact. Its actual result and artifact path are reported with delivery; no staging or Git integration is included.

## Changed-file responsibilities

| File | Recovery/change |
| --- | --- |
| `src/features/piece-practice/persistence/piece-practice-runs.ts` | Recover non-destructive failure handling and transactional terminal save/retention; retain schema and revision behavior |
| `src/features/piece-practice/persistence/piece-practice-runs.test.ts` | Recover IndexedDB failure/rollback/retention cases; extend read-failure, pending-commit, successive-retention, queue-recovery, and both lifecycle-ordering cases |
| `src/features/piece-practice/components/piece-practice-session.tsx` | Recover replacement-before-terminalization ordering and preservation of prior checkpoint evidence on failed Restart Piece |
| `src/features/piece-practice/components/piece-practice-session.test.tsx` | Recover successful, failed, and interrupted restart scenarios through the real store and fake transaction boundary; verify reopened recovery |
| `src/features/app-update/app-updates.ts` | Recover sequence 21 announcement for the narrow save-recovery behavior; date the unpublished entry 24 November |
| `src/features/app-update/app-updates.test.ts` | Preserve historical search announcement/acknowledgment tests and verify the new entry against the authoritative package version |
| `package.json` | Recover the coordinated patch bump from 2.9.25 to 2.9.26; dependency declarations and scripts unchanged |
| `pnpm-workspace.yaml` | Explicit local virtual store and explicit-install workflow, preventing script-time metadata repair/install |
| `README.md` | Recover current version and save-recovery description; link the recovery findings and remaining risks |
| `docs/ARCHITECTURE.md` | Recover current atomic-retention and restart-ordering contracts |
| `docs/TESTING.md` | Recover failed-save/restart manual QA guidance; add current worktree preparation and verification procedure |
| `docs/audits/2026-11-24-persistence-recovery.md` | New durable recovery inventory, scope/limitations, dependency diagnosis, validation, file summary, and next-pathway recommendations |

After the owner reviews and commits this recovery and confirms verification, both retained worktrees can be retired through Sotré: the original contains no unique implementation and all ten retry files have been accounted for. Keep them until that integration is secured. Their branches, paths, stored history, and retained source contents remain untouched in this session.

Suggested Conventional Commit: `fix(persistence): recover safe Piece Practice saves (v2.9.26)`.
