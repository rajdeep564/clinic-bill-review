# Clinic bill review

A React and TypeScript take-home for reviewing AI-prepared bills and the rules learned from corrections.

## Run locally

Use Node 22.12+ and run `npm ci`, then `npm run dev`. Open http://localhost:5173. Run `npm test` for the draft, translation and store tests and `npm run build` for type checking and the Vite production build. Vercel serves the generated dist directory. The included rewrite supports direct links to /rules.

## Review workflow

On a laptop, the queue stays beside the selected bill. The manager can compare charges with the AI explanation before deciding. On a phone, tap a patient to open the full bill. Search by name or bill number. Search keeps selected bills and shows how many are outside the results. The confirmation lists every selected bill with its warnings. Changing tabs clears the selection.

## Review and saving

- A context and reducer hold bills and rules across both routes. The two lists load independently. The supplied mock API is unchanged and resets on refresh.
- Pending bills with warnings come first. I treat any API flag or confidence below 60% as a warning. The manager can select unflagged bills together or add flagged bills individually. The confirmation lists patients, IDs, amounts, total and warnings.
- Each item has a synchronous lock in a ref. A second click cannot start another save while the first request is pending. Buttons show progress and records update only after a successful response.
- Bulk approval returns one result per bill. Successful bills move to Reviewed. The banner names failed IDs and retries only retryable approval failures. Changing a failed bill through edit or rejection takes it out of that approval batch. Failed forms retain the entered values.
- Editing recalculates the total and leaves the bill pending. The AI notes and flags describe the original assessment, as specified by the API.

## Quick checks

- Open /?mock=review and select B-1004, B-1005 and B-1017. Confirm together, then retry until done. Only B-1004 and B-1017 fail initially. B-1017 takes three retries. The counter should show seven saves and zero duplicate sends.
- Try /?mock=empty, /?mock=slow and /?mock=load-error. For the rules error state open /rules?mock=load-error directly.
- Edit B-1004 after a fresh load to check that a failed save keeps the draft. Confirm the dressing rule to check a rule retry.

## Language and next steps

Switch between English and ગુજરાતી in the header. Only the language preference is stored locally. Use either keyboard for quantities, prices and discounts. Dates, percentages and rupees use Intl.

The two dictionaries in src/i18n cover UI copy and plural forms. Gujarati also includes display translations for the supplied mock rules, notes and standard charges. The mock patient names are transliterated for display. Bill numbers, phone numbers and prices use Gujarati digits in Gujarati mode. Search accepts the original English names and IDs as well as their Gujarati forms. The API still receives original identifiers, and staff-entered text stays as written. New server content falls back to the original text. A real API should supply localized notes and service labels.

With more time I would review the Gujarati wording with clinic staff, watch them process a busy queue and automate the browser checks.

## Interface details

The loading placeholders follow the queue and receipt layout. Transitions respect reduced motion. The icon component includes the selected SVGs from lucide-react 1.91.0. Its license ships in public/lucide-LICENSE.txt.

## AI tools

Claude Code helped with the initial implementation. OpenAI Codex reviewed the save logic, redesigned the review flow, drafted the Gujarati translations and added tests. One issue in the initial implementation surfaced when tracing a failed bulk approval followed by a different action. The banner inferred success from a missing error, so editing the bill could count it as approved. The reducer now removes that bill from the approval batch and regression tests cover edits, rejections and dismissed failures.
