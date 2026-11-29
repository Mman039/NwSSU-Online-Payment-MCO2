# NWSSU Online Payment System

## Project layout

- `index.html` and `login.html` are the public landing and sign-in pages.
- `admin.html/` contains the cashier dashboard, student profile lookup, and
  booklet management pages.
- `admin2.html/` contains the ASBAO purchase-claim dashboard.
- `student.html/` contains student pages for the dashboard, profile, catalog,
  cart, checkout, receipts, and transaction history.
- `css/` contains page styles and shared theme/header styles.
- `js/` contains browser-side page logic and API/session helpers.
- `server/` contains the Express API, trusted product catalog, security helpers,
  database schema, and numbered migrations.
- `photos/` contains the logo and page background images.

Page directories retain their existing names because those paths are part of
the current page URLs.

## Main workflows

- Students browse products, manage a session-based cart, check out through
  Xendit using GCash, and view saved transactions and receipts.
- The cashier reviews transactions and payment notifications, searches student
  profiles, and configures booklet quantities. Each selected subject requires
  two booklets.
- ASBAO reviews paid purchases and updates item claim statuses.
- The server also provides academic-term, fee, assessment, and assessment
  checkout API support.

The server validates product quantities and calculates prices from its trusted
catalog/database. A purchase is recorded before checkout and its payment status
changes only after provider confirmation.

## Run locally

Requirements: Node.js 20 or newer and PostgreSQL.

1. Create a PostgreSQL database.
2. Provide a private `.env` file with `DATABASE_URL`, `XENDIT_SECRET_KEY`,
   `XENDIT_WEBHOOK_TOKEN`, `NWSSU_ADMIN_PASSWORD`, and
   `NWSSU_ADMIN2_PASSWORD`. Initial cashier/ASBAO passwords must be at least
   12 characters. Set `PORT` and `APP_URL` when the defaults do not match your
   local setup. Never commit `.env` or expose provider secrets in browser code.
3. Install dependencies with `npm install`.
4. Start the server with `npm start`.
5. Open `http://localhost:<PORT>/login.html`.

The server requires `DATABASE_URL` and runs the numbered migrations in order
during startup. Keep historical migration files: they are part of database
initialization and upgrades.

Run the automated tests with `npm test`.

## Database notes

`server/schema.sql` defines the core account, student, purchase, payment,
receipt, claim, notification, and session tables. Numbered migrations add the
academic structure, booklet configuration, assessment support, and payment
updates. Migrations also preserve and align data from earlier versions. Back up
the database before deploying schema changes; do not remove financial records
or migration history as part of routine source cleanup.
