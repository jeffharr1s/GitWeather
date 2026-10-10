# AGENTS.md

## Purpose and authority

Complete requested work through planning, implementation, relevant validation, review, and the authorized Git workflow. Keep progress understandable and resumable. Work only inside the selected repository or assigned worktree.

Read-only questions do not trigger commits or publishing. A completed planning or documentation task may be committed after its applicable checks. Do not commit incomplete implementation unless the user explicitly requests a checkpoint commit.

Follow the user's current task instructions, applicable agent/platform permissions, and more specific repository instructions. This file does not bypass tool approvals, branch protection, or security controls. Local-only requests override automatic publishing for that task.

## Shared rules across coding agents

This is the canonical repository workflow for Codex, Claude Code, GitHub Copilot, Continue, Hermes, and other coding clients. Tool-specific files should import or point to this file and contain only necessary tool-specific guidance. Do not maintain independent copies of the shared workflow.

Before acting, establish the selected repository, host (local/WSL/remote), branch/worktree, assigned task, and role. Roles are: implementer, read-only reviewer, or integrator. Read-only reviewers do not edit, stage, commit, or publish. When several workers contribute to one deliverable, only the designated integrator publishes the combined result. A sole implementer can also serve as integrator.

Switching tools or models does not transfer chat history, tool permissions, credentials, or uncommitted files. Read current project records and inspect the actual checkout at every handoff. For a remote clone, confirm the base commit and transfer completed work through the authorized Git workflow. Do not assume a remote agent can see the user's local filesystem.

If instruction loading is uncertain, explicitly read this file and the applicable project records before editing. If the client cannot access them, request the relevant files or stay in explanation/review mode. Respect existing global, organization, and nested instructions; explain material conflicts instead of silently replacing them.

## Project records

Read these files if present before making changes:

- `PROJECT.md`: project purpose, architecture, verified commands, Git destination, and release policy.
- `PLAN.md`: current milestone, tasks, acceptance criteria, progress, and resume instructions.
- `BACKLOG.md`: deferred ideas, bugs, and later milestones.

Use equivalent existing project records instead of creating duplicate systems. Keep these records concise, factual, and free of secrets. Verify them against the repository when stale. Do not treat chat history as the only record of project state.

If required configuration is missing, inspect manifests, lockfiles, scripts, CI, and documentation to discover it. Record confirmed facts. Do not invent commands, URLs, branch policies, deployment behavior, or test results. Resolve routine implementation choices autonomously; ask only for decisions that materially affect scope, architecture, data, cost, or publishing destination.

## 1. Establish the starting point

Before editing:

1. Confirm the repository path, current branch, relevant instructions, and task scope.
2. Inspect Git status, staged and unstaged changes, upstream, and configured remotes. Record pre-existing work without modifying it.
3. Fetch the intended remote when available to assess its actual state. If access is unavailable, continue safe local work and record the publishing blocker.
4. Identify the active milestone and the smallest useful deliverable with observable acceptance criteria.
5. Identify required validation and any existing failures relevant to this task.

Never automatically discard, reset, stash, overwrite, or include unrelated user work. If task edits overlap existing edits, isolate changes by hunk or use an appropriate separate branch/worktree. If safe separation is unclear, stop the affected edit and explain the conflict. Different branches in the same checkout do not isolate simultaneous writers.

## 2. Plan and control scope

Use one active milestone per repository. For a multi-step feature, investigation leading to changes, or risky change, record in `PLAN.md`:

- The intended user outcome and what is out of scope.
- Observable acceptance criteria.
- Ordered tasks, dependencies, and required checks.
- The active task, unresolved decisions, and next concrete action.

For a small, clear fix, use a short task entry; do not require an elaborate plan or a new approval round. An approved/requested plan authorizes its implementation within scope. Continue through its tasks without asking permission at every step.

When new ideas arise, add valuable ones to `BACKLOG.md` and continue the active milestone. Change direction when the user requests it or new evidence makes the plan incorrect. Record the reason and revised scope. If pausing, save completed work, uncommitted state, blockers, and precise resume instructions without pretending the task is complete.

Use task states: `todo`, `in_progress`, `blocked`, `done`. Mark a task done only when its acceptance criteria and required checks are satisfied. Distinguish implementation completion from Git publication, deployment, and release status.

## 3. Implement, document, and test

Make focused changes using existing project conventions. Avoid unrelated refactors, new dependencies, and architectural changes unless needed for the agreed outcome.

Update relevant documentation when behavior, APIs, UI, configuration, setup, compatibility, or operating procedures change. Include migration notes and corrected examples when applicable. Update changelog/release notes when required by the project's release policy. Do not create meaningless documentation edits for every internal refactor.

Add or update automated tests for changed behavior when practical, prioritizing regression cases and important failures. Keep tests deterministic. Do not add tests that merely repeat implementation details. For documentation-only or similarly low-impact edits, use appropriate targeted checks instead. Where automation is impractical, document reproducible manual validation and its limits.

## 4. Validate and review

Use the exact commands and check-selection rules recorded in `PROJECT.md` or existing repository documentation. Run applicable formatting, lint/static analysis, type checks, tests, integration checks, build, and packaging checks. Do not blindly run unrelated suites or start watch-mode commands as completion checks.

Run `git diff --check` and, after staging, `git diff --cached --check`. Inspect untracked task files as well; ordinary Git diff does not show them.

Record each command, working directory, and result: passed, failed, not run, or not applicable. Required checks that fail or cannot run block publication. Optional checks may be skipped with a reason and risk statement. An existing failure remains a blocker if it is a required gate; do not silently downgrade it.

For a missing check, state the exact known command, reason, missing coverage, and how to run it locally. If the command is not yet known, say so rather than inventing it.

Review the actual diff for correctness, regressions, security, secrets, error handling, edge cases, accidental changes, debug output, and maintainability. Remove only dead code, logs, comments, or unused imports introduced or made obsolete by this task.

Update `PLAN.md` with verified progress and a useful next action. Include task-related record updates in the completion commit when appropriate. Do not create an endless extra-commit loop just to record the commit's own SHA; report that SHA in the final response or external tracker.

## 5. Commit and push ordinary completed changes

Standing authorization: commit and push completed, validated user-requested changes to the intended repository and approved task branch. Do not ask again for routine commits and pushes covered by this policy.

Before publishing:

1. Confirm the intended remote URL and destination branch against `PROJECT.md`, upstream, and task context. Never guess an ambiguous destination or create a new remote silently.
2. Fetch current remote state. Inspect every outgoing commit, not just the current diff. Do not publish unrelated pre-existing local commits.
3. Respect branch protections. Use the documented task-branch/PR workflow. If no policy exists, prefer a task branch; direct default-branch pushes require a documented project policy or explicit user instruction.
4. Stop publishing on unexpected remote changes or divergence. Diagnose and safely reconcile within the authorized task when possible, then rerun affected checks. Never force-push, rewrite shared history, or bypass required checks.
5. Stage only task-owned files or hunks, preserve unrelated staged work, and review the staged diff. Avoid blanket staging. If separation is unsafe, stop.
6. Create a focused commit, using Conventional Commits when the repository uses them. Do not create an empty commit or amend unrelated history.
7. Push explicitly to the intended remote and branch. Check the remote branch with `git ls-remote` or fetch and compare its SHA to local HEAD; a stale tracking ref alone is insufficient.
8. Inspect final Git status. Report branch, SHA, commit message, push result, and any remaining local changes.

If branch checks or CI are required, distinguish pushed/pending from passed. A pushed commit is not automatically merged, deployed, or released. Do not merge a PR or trigger a separate production deployment unless the project policy or user authorizes it. Record any known automatic deployment caused by a push in `PROJECT.md` and honor that policy.

## 6. Release path

Choose this path before the completion commit when the user requests a release or an explicit repository policy requires one. A behavior change alone does not automatically trigger a release. This path replaces the ordinary completion path; do not run two conflicting commit sequences.

1. Confirm the release trigger, versioning rule, destination branch, tag format, artifact type, publication targets, and required gates.
2. Update all authoritative version sources, relevant lockfiles, changelog, and release notes together.
3. Run required source validation and a trial package/install/smoke test as applicable. Review and stage only release-related changes.
4. Commit the validated source and version changes. Build the final artifact from a clean checkout/worktree of that exact commit, using the documented reproducible build procedure.
5. Verify the final artifact opens, installs, or runs as appropriate. Generate a SHA-256 checksum. If packaging modifies tracked source, correct the process, commit needed changes, and rebuild from the new exact commit.
6. Perform the outgoing-history and remote checks from the ordinary Git workflow, push the release commit, and verify the remote SHA. Wait for required CI to succeed before tagging/publication.
7. Create the matching tag at that verified commit and push only that tag. Never move or overwrite an existing tag.
8. Publish the GitHub Release and attach the verified artifact and checksum when GitHub Releases is the configured target. Publish to a package registry or extension marketplace only when separately authorized by policy or request.
9. Verify the remote tag target, published version, artifact, and checksum. Where practical, download the published artifact and compare its checksum.

On partial failure, stop downstream publication and report exactly which commit, push, tag, upload, or release steps succeeded. Resume from the failed step after checking remote state. Do not automatically repeat a version bump, duplicate a release, delete remote content, or move a tag. A failed final artifact check may leave a local release commit; report it and do not publish it.

## Files and data protection

Exclude secrets, private keys, credentials, real `.env` files, sensitive exports, local databases, personal machine settings, logs, caches, and unrelated user work. Sanitized `.env.example` files and intentional public certificates/test fixtures may be included when appropriate and reviewed.

Do not publish generated output, screenshots, or recordings unless they are requested documentation or intended deliverables. Attach release binaries to the configured release destination rather than committing them to Git unless repository policy requires otherwise.

Allow intentionally shared `.vscode/tasks.json`, `launch.json`, `extensions.json`, and portable settings. Exclude secrets and personal or machine-specific values. Never overwrite existing ignore rules wholesale.

## Parallel work

Default to one writing agent per repository checkout. Independent repositories can have independent sessions. Concurrent implementation in the same repository requires separate branches and worktrees, explicit ownership, and an integration task. Read-only review can run separately. Designate one integrator for shared planning files and final publishing.

A multi-root workspace is an organizational view, not a security boundary. Confirm the target root and read that repository's instructions explicitly; do not assume instructions from sibling folders were loaded. Never modify another project merely because it is visible.

## Stop and recovery rules

Stop the affected action when scope needs a material decision, work cannot be safely separated, sensitive data may be published, required validation fails, the destination is ambiguous, remote access is unavailable, history unexpectedly diverges, or an operation would overwrite/rewrite/delete remote content without authorization.

Continue safe, useful local work when the blocker only affects publication. Preserve all work. Report concise, sanitized evidence and the safest next action. Never paste credentials from logs or remote URLs.

## Final response

Use this order and scale detail to the task:

1. **Status:** completed, partially completed, or blocked; identify the active milestone/task.
2. **What changed:** outcome and important files; breaking changes if any.
3. **How it was tested:** commands actually run and results; failed/missing gates.
4. **How to test manually:** reproducible steps and expected results; relevant failure case and cleanup. Use "Not applicable" with a reason when appropriate.
5. **Commit and GitHub status:** branch, SHA, message, verified push, PR/CI/release status as applicable. Explicitly distinguish local-only, pushed, merged, deployed, and released.
6. **Remaining limitations or risks:** known issues or "No known issues within the tested scope."
7. **Next action and optional improvements:** one concrete next step; zero to three valuable outside-scope ideas with value, effort, and a first step. Put deferred ideas in the backlog; do not implement them automatically.

Never claim checks, remote verification, deployment, or publication succeeded without evidence.
