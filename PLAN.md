# PLAN.md

## Active milestone: "Everything green" hygiene pass
**Outcome:** the repo passes every check that exists, has project records, and stops line-ending noise. No behavior changes to the dashboard.
**Out of scope:** adding lint/test frameworks; redesigning any feature.

| # | Task | State |
|---|---|---|
| 1 | Read-only audit (checklist in session; commands recorded in PROJECT.md) | done |
| 2 | Fix markdown lint in ACTION-ITEMS.md | done (ff63bc6) |
| 3 | Split watcher `main` into check functions; identical output across 12 stubbed scenarios | done (ff63bc6) |
| 4 | Leave `detectSantaAna` as is (must match dashboard rule) | done (decision) |
| 5 | Add PROJECT.md / PLAN.md / BACKLOG.md | done |
| 6 | `.gitattributes` (LF; CRLF for .bat) to stop autocrlf warnings | done |
| 7 | Ignore `.vscode/session-reports/` | done |
| 8 | Integrity hashes (SRI) for Chart.js + Leaflet script tags | todo: waiting on user decision |
| 9 | Re-confirm CodePulse diagnostics after opening/saving weather-watcher.js | todo: user opens file in VS Code |

**Acceptance criteria:** `node --check`, JSON, inline-script compile, PowerShell parse, `git diff --check` all pass. Playwright smoke shows 0 errors, local and live. Commits show no LF/CRLF warnings.

**Next action:** user decides on task 8. If yes, add SRI, then re-run the smoke test (charts and map must still render) and redeploy.

## Waiting on the user (outside this milestone)
- ACTION-ITEMS item 0: open https://gitweather.vercel.app on the phone, Add to Home Screen, enter keys.
- ACTION-ITEMS item 1: create `watcher/config.json` and run `install-task.ps1`, so Telegram alerts go live.
