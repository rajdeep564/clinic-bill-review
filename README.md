# Clinic bill review

A React and TypeScript take-home for reviewing AI-prepared bills and the rules learned from corrections.

## Run locally

Use Node 22.12+ and run `npm ci`, then `npm run dev`. Open http://localhost:5173. Run `npm test` for the unit tests (bill draft validation, risk helpers, store, translations and the edit dialog) and `npm run build` for type checking and the Vite production build. Vercel serves the generated dist directory. The included rewrite supports direct links to /rules.

## Review workflow

On a laptop, the queue stays beside the selected bill. On a phone, tap a patient to open the full bill, and Back returns to the same row. Search by name or bill number. The All, Flagged and Unflagged filters show live counts, and "Select unflagged" adds every bill without warnings. Search and filters keep the open bill and the selection, and show how many selected bills are hidden. The queue's tab, search, filter and selection also survive a visit to the Rules screen. Changing tabs clears the selection.

Each bill shows its warnings with a one-line tip on what to check. Money-related warnings (possible duplicate, high amount) are red and sorted first. Rules the AI used are listed with their current status, so a bill made with a rule that has since been confirmed or removed is explained correctly without changing the API flags. When the same patient has other bills today, they appear side by side with doctor, items, total and status, an alert when the charges are identical, and a link to open the other bill.

## Billing rules

Rules sit in a table with tabs for All rules, Needs review and Confirmed, with live counts. The screen opens on Needs review while anything is waiting. Each row shows the full rule, who taught it, a compact confidence meter and how many bills used it. Source bills and dates are under "View evidence". Confirm and the Remove icon line up on every row, and removal still asks for confirmation. On a phone the rows become stacked cards.

## Review and saving

- A context and reducer hold bills and rules across both routes. The two lists load independently. The supplied mock API is unchanged and resets on refresh.
- Pending bills with warnings come first. I treat any API flag or confidence below 60% as a warning. The confirmation lists patients, IDs, amounts, total and warnings.
- Each item has a synchronous lock in a ref. A second click cannot start another save while the first request is pending. Buttons show progress and records update only after a successful response.
- Bulk approval returns one result per bill. Successful bills move to Reviewed. The banner names failed IDs and retries only retryable approval failures. Changing a failed bill through edit or rejection takes it out of that approval batch. Failed forms retain the entered values.
- Editing validates as you go: errors appear when a field is left or a save is tried, and clear as soon as the value is fixed. Totals show "—" instead of a wrong number while the draft is invalid. Free (₹0) items are allowed. The AI notes and flags describe the original assessment, as specified by the API.
- Dialogs return focus to the button that opened them, or to the page if that button is gone.

## Quick checks

- Open /?mock=review and select B-1004, B-1005 and B-1017. Confirm together, then retry until done. Only B-1004 and B-1017 fail initially. B-1017 takes three retries. The counter should show seven saves and zero duplicate sends.
- Try /?mock=empty, /?mock=slow and /?mock=load-error. For the rules error state open /rules?mock=load-error directly.
- Edit B-1004 after a fresh load to check that a failed save keeps the draft. Confirm the dressing rule to check a rule retry.
- Open B-1012 to see the same-day comparison with B-1011.

## Language

Switch between English and ગુજરાતી in the header. Only the language preference is stored locally. Use either keyboard for quantities, prices and discounts. Dates, percentages and rupees use Intl.

The two dictionaries in src/i18n cover UI copy and plural forms. Gujarati also includes display translations for the supplied mock rules, notes and standard charges. The mock patient names are transliterated for display. Bill numbers, phone numbers and prices use Gujarati digits in Gujarati mode. Search accepts the original English names and IDs as well as their Gujarati forms. The API still receives original identifiers, and staff-entered text stays as written. New server content falls back to the original text. A real API should supply localized notes and service labels.

## With more time

- Optimise the frontend code and simplify some of the logic, especially the phone navigation and scroll restore on the bills screen.
- Break the larger components into smaller ones. BillsPage handles filtering, phone navigation and bulk approval in one file, and could be split along those lines.
- Keep the phone and laptop breakpoint in one place instead of repeating it in CSS and JavaScript.
- Add ESLint and Prettier for a consistent style, and automated tests for the save locks, bulk retry and the main screens.
- Review the Gujarati wording with clinic staff and watch them process a busy queue.

## Interface details

The loading placeholders follow the queue and receipt layout. Transitions respect reduced motion. The icon component includes the selected SVGs from lucide-react 1.91.0. Its license ships in public/lucide-LICENSE.txt.

## AI tools

I used Claude Code throughout: for the initial implementation, reviewing the save logic, the Gujarati translations, the UI and Billing Rules redesign, accessibility fixes and tests. Changes were checked with the unit tests, the type check and in the browser with the mock scenarios on laptop and phone sizes. One issue in the initial implementation surfaced when tracing a failed bulk approval followed by a different action. The banner inferred success from a missing error, so editing the bill could count it as approved. The reducer now removes that bill from the approval batch and regression tests cover edits, rejections and dismissed failures.
