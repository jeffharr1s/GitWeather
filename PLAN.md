# PLAN.md

## Active milestone: "Everything green" hygiene pass

**Outcome:** the repo passes every check that exists, has project records, and stops line-ending noise. No behavior changes to the dashboard.
**Out of scope:** adding lint/test frameworks; redesigning any feature.

| # | Task | State |
| --- | --- | --- |
| 1 | Read-only audit (checklist in session; commands recorded in PROJECT.md) | done |
| 2 | Fix markdown lint in ACTION-ITEMS.md | done (ff63bc6) |
| 3 | Split watcher `main` into check functions; identical output across 12 stubbed scenarios | done (ff63bc6) |
| 4 | Leave `detectSantaAna` as is (must match dashboard rule) | done (decision) |
| 5 | Add PROJECT.md / PLAN.md / BACKLOG.md | done |
| 6 | `.gitattributes` (LF; CRLF for .bat) to stop autocrlf warnings | done |
| 7 | Ignore `.vscode/session-reports/` | done |
| 8 | Integrity hashes (SRI) for Chart.js + Leaflet (js + css); verified against cdnjs and in browser | done |
| 9 | README troubleshooting: what to do if maps or charts don't show | done |
| 10 | Regression tests `tests/` (watcher alerts, CDN fingerprints) + `tests/check-cdn-online.js` | done |
| 11 | Markdown lint clean on all .md files | done |
| 12 | Re-confirm CodePulse diagnostics after saving weather-watcher.js | blocked: extension still shows its cached pre-refactor result |
| 13 | Commit (incl. AGENTS.md, CLAUDE.md), merge to main, push, redeploy so live gets SRI | done (user-approved) |

**Acceptance criteria:** `node --test tests/`, `node --check`, JSON, inline-script compile, PowerShell parse, `git diff --check` all pass. Playwright smoke shows 0 errors, maps and charts render. Commits show no LF/CRLF warnings.

**Next action:** user: phone setup (ACTION-ITEMS item 0) and watcher config (item 1). Then pick the next milestone from BACKLOG.md.

## Waiting on the user (outside this milestone)

- ACTION-ITEMS item 0: open <https://gitweather.vercel.app> on the phone, Add to Home Screen, enter keys.
- ACTION-ITEMS item 1: create `watcher/config.json` and run `install-task.ps1`, so Telegram alerts go live.
