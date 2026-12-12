# Santas Workshop e2e failures during the v1.105.1 pre-push

**Started:** 2026-12-11
**Type:** Bug fix (tests only, no app change)
**Phases:**
- 1, 2, 3 and 6 skipped: test-only change, no app behaviour or invariant touched.
- 4: implemented by the orchestrator.
- 5: ran the two specs in isolation (results below).

## Failures seen

The full e2e run for v1.105.1 (2026-12-10) failed two Santa's Workshop tests in code that release did not touch.

1. **`e2e/santas-workshop.spec.ts`, "no console error or CSP violation while the page loads".** This failed every time.
   - The page logged `requestStorageAccess: Permission denied.` four times.
   - A probe of each message's location showed it comes from Google reCAPTCHA (`www.google.com/recaptcha/enterprise/anchor`), which Zeffy's sign-up form embeds.
   - The test only ignored messages logged from `zeffy.com`.
   - After that was fixed, the test once timed out in `waitForLoadState("networkidle")`, because the reCAPTCHA can keep the network busy.
2. **`e2e/santas-workshop-crew-admin.spec.ts`.** The failing step moved between runs.
   - First run: "Closed" not visible after Close session.
   - Re-run: the registrant actions test failed instead.
   - In isolation, three runs in a row passed.
   - Every check in this file follows a POST and a `router.refresh()` that re-renders the whole server page. Late in a full serial run the dev server is slower than the default 5 s expect timeout.
   - The status and registrant components were read and no app race was found.

## Fix

1. The console filter now ignores any message whose location is a host other than the test's own base URL. A message with no location is still counted, and a CSP violation is reported against our own origin, so both are still caught. The test waits for `load` plus 2 s instead of `networkidle`. The page's load event already waits for the embedded frame.
2. The crew-admin spec uses `expect.configure({ timeout: 15_000 })` for its assertions.

## Verification

- `--repeat-each=3` on both files: 54 passed.
- With the timeout change, a single run had 17 passed and 1 failed. The failure was the `networkidle` timeout described above.
- After the `load` change, `--repeat-each=2`: 36 passed.
- eslint is clean on both files.
- Not re-run: the full 403-test suite. The crew-admin flake shows up only late in a full run, so the 15 s timeout is a hardening that is not yet proven against it.
