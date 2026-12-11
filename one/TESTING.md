# ONE manual device test matrix (release checklist)

These checks require physical devices and must be completed before claiming device certification.

## iPhone / Safari
- [ ] Open the deployed site in Safari at 320, 375 and 390 CSS px widths.
- [ ] Add to Home Screen; launch standalone and confirm safe-area spacing.
- [ ] Create/edit/complete/delete a task; verify local persistence after force-close/reopen.
- [ ] Start, pause, resume and finish each timer preset; check lock-screen/background behavior and notification permission.
- [ ] Enter/exit fullscreen focus mode; verify Escape/close behavior and orientation changes.
- [ ] Switch light/dark, all accent choices, compact layout, and Arabic RTL.
- [ ] Export/import backup and test invalid/oversized JSON rejection.
- [ ] Test offline launch after one successful online load.

## Android / Chrome
- [ ] Repeat at 320, 360, 393 and 412 CSS px widths.
- [ ] Install PWA; launch standalone and verify status/navigation bar insets.
- [ ] Repeat task, timer, notification, fullscreen, theme, personalization and backup checks.
- [ ] Test offline launch and recovery after network returns.

## User acceptance (5–10 people)
- [ ] Ask each tester to complete: add a main task, add a subtask, run a focus session, find weekly report, change appearance, export backup.
- [ ] Record device/browser, completion time, confusion points and bugs.
- [ ] Fix critical/data-loss issues before ONE 1.0.

No real-device or external-user tests are claimed as completed by this checklist alone.


## Tester result sheet

Use this sheet separately for each tester. Do not collect passwords, private task names, or other sensitive information.

| Field | Result |
|---|---|
| Tester code (T01–T10) | |
| Device / OS | |
| Browser / version | |
| Screen width | |
| Completed the six acceptance tasks? | |
| Time to finish (minutes) | |
| Where did they hesitate? | |
| Bugs / unexpected behavior | |
| Severity (critical / major / minor) | |
| Would they use ONE again? Why? | |

### Release gate

- [ ] At least 5 people have completed the flow; aim for 10.
- [ ] Every critical issue is fixed and retested.
- [ ] No data-loss issue remains open.
- [ ] Testers confirmed that the core flow is understandable without coaching.
- [ ] Results are dated and summarized before calling item 40 complete.

**Status:** checklist and recording template prepared; no external participants have been tested yet.
