# Demo seed photos

Static images for the walkthrough dataset created by `scripts/demo-data.mjs`.
Served by the frontend at `/seed/<category>/<file>` — no backend disk or object
store involved. Real user-submitted photos are separate and go through the
backend (`/uploads/...`).

One folder per issue category: `pothole`, `garbage`, `drainage`, `footpath`,
`sewage`. `OTHER` reports reuse `footpath`. The seeder maps issue type →
folder in `PHOTO_DIRS` and fails loudly if a category folder is empty, so a
report is never created without an image (enforced in the DB by
`V12__complaints_require_photo.sql`).

Source set: `docs/seed-photos-data/` (kept locally, gitignored).
