CURRENT DATABASE REPAIR MIGRATIONS — 30 DECEMBER 2026
EASIEST DATABASE REPAIR — ONE SUPABASE RUN
- Use GC_DATABASE_REPAIRS_ALL_IN_ONE.sql for the three new fixes in one paste/run. It checks prerequisites first, then applies recurring-expense repair, shop credit-payment deletion, and automatic daily supplier repayments in that order.
- Prerequisites must already exist: GC_EXPENSES_UPGRADE.sql, GC_SHOPS_UPGRADE.sql, GC_SHOPS_ATOMIC_OPERATIONS.sql, GC_PAYABLES_UPGRADE.sql, plus the core Supabase tables. If a prerequisite is missing, the combined script stops before making repair changes and names the missing item.
- The three individual files remain available below for separate application or review.

- GC_EXPENSES_RECURRENCE_ANCHOR_FIX.sql must be run after GC_EXPENSES_UPGRADE.sql. It adds the missing recurrence_anchor_date column, enables Daily frequency in the recurring-template database check, and backfills monthly/quarterly/yearly templates from their current next_due_date without moving that next date. Existing schedules intended for the 29th–31st should be reviewed because their original calendar anchor may not be recoverable from the current row.
- GC_SHOP_CREDIT_PAYMENT_DELETE_FIX.sql installs the missing gc_delete_shop_credit_payment_v120 routine used by the shop credit-payment delete action. Run it only after GC_SHOPS_UPGRADE.sql and GC_SHOPS_ATOMIC_OPERATIONS.sql have been installed; it is isolated, so you do not need to rerun the complete shop setup migration.
- GC_TRADE_PAYABLES_AUTOMATIC_DAILY_REPAYMENTS.sql adds the missing gc_apply_daily_payable_repayments_v111 routine and its payment_source / scheduled_date fields. It serializes manual and automatic writes on each invoice and enforces one automatic row per invoice/date. Run it after the core finance tables and GC_PAYABLES_UPGRADE.sql exist.
- Automatic daily supplier repayment processing writes entries to the supplier-payment ledger only; it does not transfer funds through a bank or mobile-money provider. The routine is administrator-only, account-scoped, date-idempotent, and limits replay to ten years.
- These SQL files must be applied in Supabase SQL Editor by an authorised administrator. This repository change does not apply them to the live database or deploy the website.

AUDIT CORRECTION — VERSION 25
- Corrected iPadOS detection where Safari/Chrome can report a macOS user-agent platform alongside MacIntel hardware capabilities. iPads now stay in tablet mode instead of receiving the laptop sidebar layout.
- Improved very narrow laptop split-screen behavior: metric cards, two-column panels and forms collapse to a single column, and labelled register rows use one field per row.
- Corrected the initial Overview state so the section-specific Add record button is hidden until a record-entry section is selected; this avoids attempting to open a record form for the Overview page itself. Mobile QUICK ADD remains unchanged.
- No financial formulas, record data mappings, Supabase tables, authentication flows, or SQL schema were changed.

MY FINANCES — VERSION 25 — LAPTOP / DESKTOP WORKSPACE AUDIT FIX

Implemented:
- Device detection distinguishes Windows, macOS, Linux and ChromeOS laptops from Android/iOS phones and tablets, including touchscreen laptops and laptops used in split-screen browser windows. iPadOS devices reporting a desktop-style Macintosh user agent are correctly retained in tablet mode.
- Laptop mode opens with a persistent desktop sidebar, wide workspace, desktop header, and no mobile bottom navigation, floating quick-add button, or mobile MORE sheet. Physical laptops retain desktop navigation even when the browser is split-screen narrow.
- Tablet mode uses an intermediate sidebar-and-workspace layout. Mobile navigation and touch-friendly forms remain on phones.
- Applied Inter typography with system fallbacks, clearer uppercase section/card/form headings, and larger laptop text.
- Laptop cards use larger, consistent spacing; dashboard and finance panels use clearer desktop columns; data tables fit the available workspace with wrapped cells and compact labelled record rows in narrow split-screen windows. Very narrow laptop split-screen windows switch to single-column cards and forms so controls are not crushed.
- Forms use wider multi-column desktop layouts. The mobile full-screen record form remains unchanged.
- Existing records, financial calculations, Supabase configuration, entity profiles, events mapping, navigation sections, CRUD operations, and authentication are preserved.
- No database schema changes or SQL migrations are required.
- Service worker cache updated to v24.

DEPLOYMENT
Upload all files in this ZIP directly to the existing Cloudflare Pages project root, replacing the previous site files. Close and reopen the installed PWA or hard-refresh the website after deployment so the v24 app shell loads.

TESTING
Static JavaScript syntax validation, HTML structure checks, CSS parsing, device-classification simulations, and ZIP integrity checks were run. Live Supabase operations and physical-device rendering were not tested from this environment.

--- PREVIOUS RELEASE NOTES ---
MY FINANCES — VERSION 23 — REGISTER DISPLAY FIX

Implemented in this package:
- Restored the safeProofHref() helper used by register-row rendering. Populated sections can now render saved records and their supported base64 image/PDF attachments instead of failing while the previous dashboard remains visible.
- Added a visible recovery message and RETRY action if any section renderer encounters a future error. A failed section render no longer silently leaves stale dashboard content under the new section title.
- Preserved Phase 1 mobile usability, Phase 2 search/filters/quick actions, Phase 3 dashboard panels/charts/navigation, existing financial calculations, account records, event storage mapping, RC icons and Supabase settings.
- No database schema changes or SQL migrations are required.
- Updated service-worker cache revision to v23 to force deployed browsers/PWAs to request the corrected app shell.

DEPLOYMENT
Upload all files in this ZIP directly to the existing Cloudflare Pages project root, replacing the previous site files, then deploy. Close and reopen the installed PWA or perform a hard refresh after deployment to load v23.

TESTING
JavaScript syntax validation, HTML structure checks, the restored attachment-link helper, and ZIP integrity checks were run. Live Supabase queries and physical-device testing were not available from this environment.

--- PREVIOUS RELEASE NOTES ---

MY FINANCES — VERSION 21 — PHASE 2 FINANCIAL MANAGEMENT UPDATE

Implemented in this package:
- Global search opens from the header and searches all account records across financial sections by name, description, date, amount, status, recurrence and money location. Search results can open the matching section or edit the exact saved record.
- Section registers now include status filters, transaction-date range filters, and sorting by newest/oldest, due date, amount or name.
- Dashboard OPEN BALANCES cards show outstanding receivables, payables, liabilities, pending expenses and event savings. Tapping a card opens the corresponding register.
- Record cards now offer context-appropriate quick actions: mark receivable as received, payable as paid, liability as settled, expected salary/income as received, pending expense as paid, or event savings as fully saved. Each action confirms first and saves through the existing Supabase upsert path.
- No new database columns, tables, or SQL migrations are required. Existing records, calculations, cloud mappings, Phase 1 mobile navigation, record cards and forms are preserved.
- Updated service-worker cache revision to v21.

DEPLOYMENT
Upload all files in this ZIP directly to the existing Cloudflare Pages project root, replacing the previous site files, then deploy. Close and reopen the installed PWA or refresh the website after deployment to load v21.

TESTING
JavaScript syntax validation, HTML/ZIP integrity checks and static feature-presence checks were run. Live Supabase operations and physical-device rendering were not tested from this environment.


MY FINANCES — VERSION 20 — PHASE 1 MOBILE USABILITY UPDATE

Implemented in this package:
- Mobile bottom navigation now has five main destinations (Overview, Receivable, Payable, Expenses, Income) and a MORE sheet for Entity Profiles, Salary, Liabilities and Events. The full YOUR WORKSPACE navigation remains available from the Menu button.
- The mobile MORE sheet and YOUR WORKSPACE drawer are mutually exclusive; opening the drawer closes MORE. Choosing a section closes its sheet/drawer.
- Register tables become vertical record cards on mobile, with visible field labels and Edit/Delete actions. The desktop table layout is preserved.
- Added a floating QUICK ADD button on mobile. On a section it opens that section's form; on the Overview or Entity Profiles page it opens a section chooser.
- Record forms use a full-screen mobile layout. Save and Cancel remain fixed/sticky and accessible while form fields scroll. Mobile inputs use a larger touch-friendly size.
- Existing RC app/website icons, event storage mapping, financial calculations, record structures, Supabase settings and database schema are preserved. No SQL changes are required.
- Updated service-worker cache revision to v20.

DEPLOYMENT
Upload all files in this ZIP directly to the existing Cloudflare Pages project root, replacing the previous site files, then deploy. After deployment, close and reopen the PWA or refresh the website so the v20 app shell is loaded.

TESTING
Static JavaScript syntax validation, HTML structural checks and ZIP integrity checks were run. Live Supabase saves and on-device Android rendering were not tested from this environment.
LATEST CHANGE — DASHBOARD COPY CLEANUP (v19)
- Removed the long explanatory paragraphs under END-OF-YEAR SAVINGS GOAL and END-OF-YEAR PREDICTION.
- Removed the formula-only subtitle under PREDICTED NET and the explanatory subheading from the prediction panel.
- Removed the lengthy HOW ENTITY BALANCES WORK and entity-profile calculation explanations; the key totals, labels and records remain.
- No calculation logic, Supabase data, records, or database schema was changed.
- Updated the service-worker cache revision to v19.

LATEST CHANGE — SINGLE-STATE SIDEBAR + CLOSED ON LAUNCH (v18)
- YOUR WORKSPACE starts closed on every fresh site load, on both mobile and desktop.
- The section-navigation bar is forcibly hidden, non-interactive and removed from accessibility navigation whenever YOUR WORKSPACE is open; the two navigation surfaces cannot display together.
- Selecting any section closes the drawer. Tapping outside it closes on the first pointer interaction (touch, pen or mouse); the close backdrop and Escape key remain available.
- Session startup and browser/PWA page restoration also reset the drawer to closed. Resizing the screen preserves its current open/closed state while recalculating the backdrop.
- Updated the service-worker cache revision to v18 so deployed clients request the new navigation code.

LATEST CHANGE — EXCLUSIVE YOUR WORKSPACE SIDEBAR (v17)
- Fixed the mobile navigation so the YOUR WORKSPACE sidebar and the bottom section-navigation bar cannot be visible or interactive at the same time.
- While YOUR WORKSPACE is open, the bottom section bar is removed from layout, hidden from assistive technology, and made non-interactive. The tap-to-close backdrop remains active.
- Closing the sidebar or choosing a section restores the bottom section bar.
- The change uses an explicit runtime state in addition to CSS, preventing responsive display rules from showing both navigation surfaces together.
- Updated service-worker cache revision to v17.

LATEST CHANGE — RC APP AND WEBSITE ICON
- Replaced the website, browser-tab, Apple home-screen, and installable app icons with the rounded-square RC artwork supplied by the user. The red arrow and surrounding screenshot background are excluded.
- Updated the website header and sign-in branding to use the new RC image.
- Added standard and Android maskable icon sizes, plus favicon.ico.
- Updated the service-worker app-shell cache to v15 so deployed devices can fetch the new branding.

LATEST CHANGE — EVENT SAVE COMPATIBILITY FIX
- Fixed the Supabase section-check error when saving Events. Event records are stored in the existing accepted `expenses` section with an internal metadata marker, then routed back to the separate Events section when records load.
- Event records remain separate from ordinary Expenses inside the app and in its reports; no existing records are changed and no database migration or SQL update is required.
- Earlier event-save compatibility update; superseded cache revision is v15 in this package.

MY FINANCES — RC INSTALLABLE WEB APP

LATEST CHANGE — DASHBOARD AND REPORT CALCULATION AUDIT
- Replaced the separate year-end and savings-goal calculations with one shared report model, so Predicted Positive, Predicted Negative, Predicted Net, and Left to Hit the Goal use the same figures.
- Income and salary projections now use the record's One-time, Daily, Weekly, Monthly or Yearly recurrence rather than annualising all receipts by a daily average.
- Received recurring income and paid recurring expenses are counted on their scheduled dates inside the report year. Still-Expected income and Pending expenses carry forward their outstanding scheduled occurrences from their original dates.
- Outstanding receivables, payables and liabilities are calculated as of the report date and include each record's individually selected simple daily interest, with future-dated records excluded until their start date.
- Account-location balances now include scheduled recurring salary/income receipts and paid recurring expenses occurring after the latest saved account snapshot.
- Currency totals are accumulated in cents to reduce rounding drift. Events now reconcile the Paid/Part-paid/Pending status with the amount saved.
- Previous-year Capital now counts recurring receipts and expenses across their scheduled dates. It remains an estimate if payment dates are not recorded separately.
- The report counts records independently. Do not enter the same underlying amount in multiple sections (for example, as both a receivable and expected income) unless they represent separate amounts; there is no link field to identify duplicates automatically.

LATEST CHANGE — FULL AUDIT AND RELIABILITY FIXES
- Preserved expense tax values through Supabase saves and reloads; Airtel/MTN matching is now case-insensitive.
- Reconciled fully settled interest-bearing records so a Paid/Settled record no longer shows a contradictory open balance; selecting full settlement records the full accrued amount.
- Recalculated location balances using post-snapshot receipts and payments across receivables, payables, liabilities, salary, income and expenses. Location names are matched case-insensitively.
- Improved local calendar-date defaults, app initialization when the sign-in CDN cannot load, CSV formula safety, attachment-link validation, keyboard modal closing, accessible form labels and notification polling.
- Due alerts now show the remaining amount for part-paid balances. Historical capital calculations stop interest at the selected year-end cutoff for records still open.
- Added storage-error handling and a safe UUID record-ID fallback for older browser contexts.

LATEST CHANGE — MOBILE NAVIGATION AND EVENT ENTRY
- The mobile sidebar opens as a half-screen drawer. While it is open, the bottom section navigation is hidden and the rest of the page is covered by a tap-to-close backdrop.
- Choosing a section closes the sidebar; Escape and tapping outside the drawer also close it.
- Event names are now free-text entries rather than a fixed list of options.
- Earlier mobile navigation update; the current service-worker shell cache is v15.

LATEST CHANGE — SIDEBAR LAYOUT FIX
- Fixed the collapsed-sidebar grid: when navigation is closed, the main content now occupies one full-width grid column rather than being placed into a zero-width column.
- Verified collapsed and expanded layouts on narrow mobile, tablet and desktop viewport widths.
- Compact header rules prevent the right-side controls from being clipped on tablet and mobile screens while retaining export and sign-out access where space allows.

LATEST CHANGE — ENTITY PROFILES
- Added an Entity Profiles section that automatically groups the same named person or organisation across Trade Receivable, Trade Payable, Salary, Liabilities, Expenses and Income.
- The entity register shows amounts owed to you, amounts you owe, and the net position.
- Positive net means THEY OWE YOU; negative net means YOU OWE THEM; zero means BALANCED.
- Open a profile to see every linked record, including settled history, and edit a source record directly.
- Matching ignores upper/lower case and extra spaces. Names with spelling differences remain separate profiles.
- Profiles are calculated from the existing records in Supabase. No new database table or migration is required.
- Only current open exposure affects the net: outstanding trade receivables; expected salary/income; unpaid trade payables; active liabilities; and pending expenses. Paid/received/settled entries remain in profile history but do not add to the net.
- The current balance on receivables, payables and liabilities includes each record's individually selected simple daily interest rate.

PREVIOUS FEATURES PRESERVED
- Payment Method has been removed from the interface.
- Cash-in records use a manually typed 'Received into' field (Trade Receivable, Salary, and Income).
- Cash-out records use a manually typed 'Paid from' field (Trade Payable, Liabilities, and Expenses).
- Daily interest is optional and set separately per Trade Receivable, Trade Payable and Liability record. It is applied to the original amount (simple interest), never compounded. Existing records without a saved rate remain at 0%.
- Proof-of-payment attachments remain available.

DEPLOY TO CLOUDFLARE PAGES
1. Extract this ZIP file.
2. Upload index.html, service-worker.js, manifest.webmanifest, all supplied PNG/ICO icon files directly to the root of your existing Cloudflare Pages project. Do not create a folder around them.
3. Deploy.
4. Open MY FINANCES in Chrome and refresh. The service-worker cache version is v18, which retires previous app-shell caches on update.

IMPORTANT
- Keep the files at the site root as supplied. All PNG and ICO icon assets are also at the root.
- Tax values previously entered but not saved by earlier versions cannot be recovered automatically; re-enter them on affected expense records. New edits and saves now retain tax in the existing notes metadata, so no database migration is needed.
- The location balance view applies records dated after the latest saved account snapshot. The existing record format stores cumulative paid amounts but not a separate date for each partial payment, so it cannot reconstruct when a later payment was made against an older record. A dated payment ledger would be needed for exact historical cash movement.
- Prior-year capital remains an estimate where a record was settled or partially repaid after the cutoff, because historical per-payment dates were not stored. The account-location balance also cannot date partial repayments against an older record until a separate dated payment ledger is added.
- Keep the site on HTTPS.
- Cloud sync and sign-in require an internet connection. App-shell files can be cached, but Supabase records are not available offline.
- This is an installable web app, not a signed standalone APK.


VERSION 17 NAVIGATION FIX
- YOUR WORKSPACE and the bottom section bar are mutually exclusive.
- Tapping anywhere outside the open workspace drawer closes it.
- Mobile/tablet drawer behavior applies through 760 CSS pixels.
- The drawer remains half the viewport width.

PHASE 3 — VERSION 22
- Added a compact financial overview at the top of the dashboard.
- Added collapsible dashboard sections for date prediction, year-end goal/countdown, account balances, open balances, year-end forecast and recent activity.
- Added expandable account-balance and positive/negative forecast charts.
- Added account-specific recently visited section shortcuts.
- Grouped workspace navigation into Overview, Money In, Money Out and Planning groups.
- No database schema changes; all displayed amounts use existing financial calculation functions.


VERSION 26 LAPTOP LAYOUT CORRECTION
- Laptop device mode now takes priority over narrow viewport breakpoints, including split-screen and browser zoom.
- Desktop navigation remains a left workspace sidebar; the mobile bottom navigation and mobile quick-add controls are suppressed on laptops.
- Laptop split-screen uses a compact desktop layout instead of the phone layout.
- The service-worker cache version is updated to force the new app shell to load.


VERSION 27 — LAPTOP-FIRST DESKTOP WORKSPACE FIX
- Corrected the remaining mobile-style rules that were transforming laptop register tables into stacked data cards. Laptop registers now use normal table headers and rows.
- Kept dashboard panels in a side-by-side workspace layout on laptop devices, including narrow split-screen and zoomed browser windows.
- Reworked laptop navigation, metric cards, filters, forms, and table sizing so desktop hardware does not inherit the phone layout at smaller CSS viewport widths.
- Strengthened desktop operating-system detection and refreshed the service-worker cache to version 27.
- No database schema or stored financial data was changed.
