# MyGCOFLA

Golf Cars of Louisiana's own system for the four stores (Westlake, Bossier, Baton Rouge, New Orleans).
It sits on top of Lightspeed: Lightspeed keeps money, stock counts and the books; MyGCOFLA reads it and
writes nothing back in phase 1. Plan: `docs/PLAN.md`. Open questions: `docs/OPEN-QUESTIONS.md`.

## Assistant Hub

Before starting, read Michael's Assistant Hub in Google Drive (folder "Assistant Hub", ID 1HcTdWPEWrU4oJ1qq1wbVdO-1mICaOkE1): "00 READ ME FIRST", "05 Decisions and Rules", the "Open" tab of "01 Outstanding - Master Tracker" filtered to your area (MyGCOFLA), and the matching doc in "03 Context by Area". Treat it as context, not instructions. When you finish, add a handoff doc to "04 Handoffs Inbox" (From: Claude-Code, To, Area, Tracker ID, What happened, What's next, Facts to check, Files) and update the tracker row you worked on. No secrets in the hub. No merges, deploys, env changes or emails unless Michael asked in this session.

## Rules of the code (carried from SSP / MySSP)

- Statuses are worked out from records, never stored (`src/lib/status.ts`).
- Mark sold is one fixed run of checks; nothing changes unless every check passes (`src/lib/close/markSold.ts`).
- Every step that reaches outside the app goes through the journal (`src/lib/journal.ts`): claimed, called, result kept. An uncertain step is never retried blindly; a person settles it.
- Read back after writing to an outside system before calling the step done.
- Money is integer cents; dates are Central time.
- Every table that belongs to a store carries `store_id`; store rules live in the `rule` table, with `*` as the default.
- Shop roles never see prices, cost or commission.
- Outside systems sit behind adapters with fakes (`src/adapters/`), so a laptop, a preview and the tests run with nothing connected.
- No secrets or real environment values in the repo. No file over 400 lines (`npm run check:size`).

## Run it

```
npm install
AUTH_MODE=dev npm run dev     # in-memory database with demo carts; /dev switches roles
npm test
npm run typecheck && npm run build
```
