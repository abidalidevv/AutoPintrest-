# PinPilot final check • 29 December 2026

## Which build to use

Use **PinPilot_Standalone_Checked.zip** for local testing. Extract into a new folder and run START_STANDALONE.bat. Do not overwrite a live installation or its data. The matching development archive is **PinPilot_Source_Checked.zip**. Both are based on the final Phase 20 archives. The original copies remain intact.

Keep dry run on for the first check. In Settings → Pin Storage, choose your preferred drive and save. The existing selection and media were left untouched during verification. A clean installation has its own database. See PIN_STORAGE.md for previous locations and backup requirements.

## What changed

- At exactly 2,500 pending creatives the preview used to report another page. A one-row lookahead now distinguishes the end of the list from a real continuation. The next mapped creative at position 2,501 still appears on the next pass.
- WordPress and RSS article cleaning used to remove ordered list boundaries before the worker saw them. The importer now keeps numbered instructions for real article layouts. Unordered supplies lists are excluded. Switching an existing article from its old flat representation to the same text with step formatting does not generate a new version event. Previously flattened articles need a normal sync to regain structure if the source still supplies it.
- An outbound feed with 5,001 due releases used to return HTTP 503. The main URL now serves up to 5,000 due records at a time, with an Atom next link to older records. The continuation uses the release time and ID to handle ties. Each request checks the emergency pause, feed, site, campaign and creative state. Existing receipts remain stored. The Websites feed dialog displays the warning from 4,000 items. A feed reader may choose to fetch only the first page. Actual Pinterest import of older pages is unverified.
- The isolated test runner now includes the font fixtures and loads its setup modules from the repository so Windows temporary folders containing a hash character work with Vite.

## Evidence and scope

- The three new boundary checks failed on the previous code and passed after the changes. The final focused run passed 11 checks across the storage and Phase 20 suites. The import case used local simulated WordPress and RSS responses. It also checked a formatting upgrade and a 1000 × 1500 editorial PNG.
- The integrations, database, worker and API packages compiled. The Next.js production build generated 19 pages. A separate smoke test using the bundled Windows Node runtime and a synthetic image rendered three source instructions into a 1000 × 1500 PNG of 84,120 bytes. Fontconfig reported a cache permission warning in the sandbox. Rendering completed.
- The full isolated PostgreSQL 16 run applied 13 migrations with no schema difference. It passed 350 tests, skipped one real Redis case and lost the Phase 14 rendering process with Windows exit code 3221226356. All four tests from that file passed in a separate rerun in 9.59 seconds. Combined coverage is 354 of 355 passing across runs. The process exit remains unexplained. The suite used a queue substitute and offline fixtures. The temporary database stopped cleanly.
- The Windows sandbox denied startup of the bundled Redis executable. Real Redis restart recovery, the complete Windows launcher and interactive browser flow for this updated build were not verified. No live posting, account sign-in, cloud upload or real website crawl was attempted. Mode C preview and sandbox jobs are not proof of live publishing.

## Small first run

Sync Garden Crafted, choose one article that has a numbered list, generate one draft and review its headline, PNG, steps and destination. Check its location in the saved drive. Use one authorized board for a controlled delivery check when ready. Count a publication only after confirming the resulting Pin and link on Pinterest.
