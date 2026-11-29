# NWSSU Online Payment System

## Simple folder guide

- `index.html` and `login.html` are the public landing and sign-in pages.
- `css/` contains every page's appearance rules. `theme.css` holds shared colors,
  fonts, button styles, and other visual settings used across the system.
- `js/` contains browser-side logic. Session files protect role pages, API files
  send requests to the server, and cart/payment files manage student and staff purchases.
- `student.html/` contains pages for students. These pages show catalogs, carts,
  payment receipts, assessments, profile details, and transaction history.
- `staff.html/` contains pages for staff members. Staff can buy catalog items,
  submit requests, track claims, and view receipts.
- `admin.html/` contains the main administrator dashboard and student management tools.
- The cashier dashboard links to separate Student Profile and Booklet Management pages.
- `admin2.html/` contains the secondary administrator and claim-management page.
- `server/` contains the Node.js and Express application. `index.js` starts the
  server and defines the API, `catalog.js` holds trusted item prices,
  `security.js` handles password and session protection, and `schema.sql`
  describes the PostgreSQL database.
- `server/migrations/` contains numbered database upgrade scripts. The server
  runs these scripts safely when the application starts.
- `photos/` contains images used in the page headers and backgrounds.
- `uploads/` stores staff attachment files. PostgreSQL stores the file names and
  request links; users cannot open these files through public static URLs.

## How a payment works

1. The browser asks the server for a product catalog.
2. The server checks the submitted item IDs and quantities against its trusted
   database/catalog prices.
3. The server creates a purchase and asks Xendit for a payment checkout.
4. Xendit tells the server that a payment succeeded through a verified webhook,
   or the server verifies the invoice when the customer returns.
5. The server saves the paid status, creates an official receipt number and
   OR number, and updates linked student assessments when needed.

Cashier booklet setup calculates two booklets for each selected subject. The
student catalog and checkout both validate the configured quantity.

## How role sign-in works

The browser sends the entered identifier and password to `/api/auth/login`.
The server verifies the password, creates an encoded random session cookie,
stores only a hash of that session value in PostgreSQL, and returns the user's role.
Each role page loads a role-session script that asks the server whether the current
browser session is still valid. An expired or wrong-role session is sent back to login.

## Run locally 

This application needs a Node.js server and a PostgreSQL database. Do not open the HTML files with `file://`.

1. Install Node.js 20 or newer and start a PostgreSQL database.
2. Create an empty database named `nwssu_payment`.
3. Copy `.env.example` to `.env`. Set `DATABASE_URL`, then set strong, unique passwords of at least 12 characters for the existing `student`, `staff`, `admin`, and `admin2` accounts.
4. The example configuration uses port `3001`. If another service is using it, choose an unused `PORT` and set `APP_URL` to the matching application origin. The local instance in this workspace uses `http://localhost:3001`.
5. Add the Xendit **test/development** secret key (`xnd_...`) and webhook verification token to `.env`. Configure an Xendit webhook for `https://your-public-host/api/xendit/webhook`; set `APP_URL` to the matching public HTTPS origin. For local webhook testing, use a trusted HTTPS tunnel and configure the webhook URL and `APP_URL` to its public origin.
6. Run `npm install`, then `npm start`.
7. Open `http://localhost:<PORT>/login.html` and sign in with a username, student ID, or assigned employee ID and its password.

The server creates and updates the PostgreSQL schema on startup and seeds the four role accounts if they do not already exist. Password environment variables are only used when an account is first created; changing one later requires a deliberate password update in the database. Starter student and administrator profile rows use the account username as a placeholder until real profile information is entered.

Student and staff orders are priced from the database catalog and recorded by the server, then sent to Xendit Invoice Checkout (GCash and test mode). A purchase is marked paid only after Xendit confirms it through a verified webhook or the server verifies the invoice when the user returns. Successful payments receive an OR number and a digital receipt number. The receipt pages display these identifiers and can be printed or saved through the browser's print dialog. Admin transaction views, student history, the staff transaction view, and the admin2 claim workflow read the persisted purchase, payment, receipt, and claim data.

## Database and migrations

The payment database follows the cashier ERD: `user_account`, `student`, `administrator`, `office`, `item`, `purchase`, `purchase_item`, `payment`, `digital_receipt`, `receipt_item`, and `claim`. Application features beyond that ERD—sessions, budget requests, cash advances, their documents, notifications, and Xendit webhook records—are retained in their own tables.

On startup, the SQL scripts in `server/migrations` adapt the previous schema. They rename the legacy account table and, if legacy transaction tables exist, transfer their transactions, items, payment statuses, and claim statuses to the ERD tables. These changes run with the schema update in a database transaction; the old transaction tables are removed only after their data is migrated. Back up the database before deploying schema changes.

## Staff attachments

Staff can attach supporting files to budget requests and cash-advance returns. The actual files are stored in the project's `uploads/` directory; PostgreSQL stores the file metadata and links each file to its request. Up to five files can be submitted per request, each up to 10 MB. Accepted formats are PDF, JPG, and PNG. Files are served through authenticated routes with role/request ownership checks; they are not exposed as public static files.

The `uploads/` folder can be empty until a staff member submits a request with attachments. It is local file storage, separate from PostgreSQL: include it in backups, and configure durable/shared storage if deploying across multiple server instances.

## Student profiles, assessments, and reports

Administrators can use **Student Profiles and Fees** on the admin dashboard to add and update student records, search by name/student ID/program, and assign employee IDs to staff accounts. Student IDs and assigned employee IDs can be used to sign in; existing usernames remain valid. Students can view their saved profile and update their email, address, and contact number.

Administrators can permanently delete a student account only when it has no purchase/payment history or other linked financial records. Deleting removes its login and profile; accounts with financial history are protected so their records remain intact.

Add an academic year and semester, configure program/year-level fees (tuition, miscellaneous, laboratory, or other), then generate assessments for matching student records. Each assessment saves a fee snapshot, and students can pay the full unpaid assessment using the existing GCash-only Xendit checkout. Confirmed payments update the assessment and retain the standard transaction and receipt records. Admins can download transaction and assessment CSV reports from the same management page. Receipts continue to use browser print/Save as PDF.

The additive `005-add-student-assessments.sql` migration adds profile fields, employee IDs, academic terms, fee setup, assessment snapshots, and checkout links without removing existing payment data. Students need a program and year level before matching assessments can be generated; an academic term needs configured fees before generation.

Never put Xendit secrets in browser JavaScript or commit `.env`. Keep test credentials configured until production payment credentials, an HTTPS deployment, durable upload storage, and production webhooks are ready.
