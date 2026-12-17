# Phase 2 — Everyday banking

[Roadmap](README.md) · [Previous phase](phase-1-core-banking.md) · [Next phase](phase-3-security-and-payments.md)

**Goal** — Users can find a frequent recipient, understand their spending
and download a statement that agrees with the ledger. The backend implements these routes. Each requires a bearer access token,
including image and statement downloads. All amounts in JSON use integer paise.

## 1. Profiles and beneficiaries

A beneficiary is a recipient a user saves for later. For example, Frank
can save Alice's INR account as “Sister”. Only Frank sees that nickname.
Saving Alice creates no payment, gives her no permissions and does not
expose her balance. Removing the saved recipient leaves past transfers intact.

| Endpoint | Behavior |
| --- | --- |
| `GET /users/me` | Return the extended profile. Keep `/auth/me` for basic login identity. |
| `PATCH /users/me` | Update allowed profile fields, such as name and phone. Keep username and credentials outside this operation. |
| `POST /users/me/avatar` | Validate image size and type and replace the profile image. |
| `GET /users/me/avatar` | Fetch the current JPEG with bearer authentication. |
| `POST /beneficiaries` | Save a verified destination account and a private nickname. |
| `GET /beneficiaries`, `GET /beneficiaries/{id}` | List or inspect the caller's saved recipients. |
| `PATCH /beneficiaries/{id}` | Rename a saved recipient. Require a new confirmation to change the destination. |
| `DELETE /beneficiaries/{id}` | Remove the saved link only. |

Send `full_name` (1–120 characters) and/or `phone_number` (a plus followed by
7–15 digits, first digit nonzero). Send null to clear either field. The profile
returns `avatar_url` when an image exists. Upload multipart field `file` with a
static PNG or JPEG up to 2 MiB and 12 megapixels. The server creates a JPEG
up to 512 × 512 pixels. Use an authenticated fetch for the image and revoke
the browser object URL when done.

To save someone, look up `GET /users/{username}/recipient`. Send the returned
`username` and `account_id` as `username` and `recipient_account_id` alongside
a `nickname` of 1–64 characters. A duplicate returns 409. The response includes
the real username, masked account number and account status. PATCH accepts
only the nickname. To change the destination, remove the link and save a new one.

Use Phase 1 recipient lookup before saving. When sending money, show the
actual recipient and masked account number alongside the nickname. Recheck
that the account is active in the transfer service.

## 2. Dashboard and spending

| Endpoint | Behavior |
| --- | --- |
| `GET /dashboard` | Return owned accounts, INR balances and recent entries. |
| `GET /dashboard/cashflow` | Summarize incoming and outgoing INR amounts by period. |
| `GET /dashboard/spending` | Group outgoing entries by category for the selected period. |

The home response includes `accounts`, `total_balance`, `currency` and the ten
latest `recent_transactions`. Both summary routes accept `from_date` and
`to_date` as inclusive YYYY-MM-DD dates in UTC. They default to the current
month through today. Reversed or future ranges return 422. Cashflow returns
`incoming` excluding deposits, `simulated_deposits`, `outgoing` as a positive
amount and `net_change` including deposits. Spending returns `total` and
`categories` with positive amounts grouped by ledger category.

Derive totals from accounts and posted entries. Avoid counting a transfer
record and its ledger entry twice. Exclude movements between a user's own
accounts from income and expense totals. Show simulated deposits separately
from earned income. Start with transaction categories already recorded.
Merchant-level breakdowns need additional classification data.

## 3. Notifications

Add `notifications` to store each user's in-app alerts. Include a recipient,
event type, related resource reference, creation time and optional read time.
Use a unique event reference per recipient to prevent duplicate alerts.

| Endpoint | Behavior |
| --- | --- |
| `GET /notifications` | Return a paginated list of the caller's alerts. |
| `GET /notifications/unread-count` | Count alerts without a read time. |
| `PATCH /notifications/{id}/read` | Mark an owned alert as read. |
| `POST /notifications/read-all` | Mark the caller's existing alerts as read. |

An alert contains `id`, `entry_id`, `event`, `created_at` and nullable `read_at`.
Use `entry_id` to load the matching transaction. Events are `deposit`,
`withdrawal`, `transfer_sent` and `transfer_received`. Only new postings generate
alerts. The unread endpoint returns `count`. Reading one twice preserves its
first read time. Read-all returns 204.

Show payment alerts only for committed transactions. A successful transfer
creates separate sender and recipient alerts. Keep internal audit details
private. A notification delivery failure must never repeat a transfer.

## 4. Statements

The `statements` table stores generated files and metadata privately in PostgreSQL. Keep the
ledger as the source for every statement.

| Endpoint | Behavior |
| --- | --- |
| `POST /accounts/{id}/statements` | Request a statement for a date range in PDF or CSV. |
| `GET /accounts/{id}/statements` | List previous requests and generation status. |
| `GET /statements/{id}/download` | Recheck ownership and return a ready statement. |

Send `from_date`, `to_date` and `format` (`pdf` or `csv`). Dates follow the same
UTC boundaries as the dashboard. A period containing more than 5,000 entries
returns 422. Generation is synchronous. A 201 response includes the statement
ID, status `ready`, period, format, account ID, INR currency, opening and closing
balances and creation time. Download the file by ID. The response is private
and includes a suggested filename in `Content-Disposition`.

Reports are fixed snapshots. A report ending today includes only activity
posted when generated. Generate a new one for subsequent activity. PDFs use
rupees with two decimal places. CSV files use signed integer paise and escape
formula-like descriptions. Stored files have no automatic expiry.

Statement and alert lists accept `limit` (1–100, default 20) and `cursor`.
Responses include `items`, `has_more` and `next_cursor`. Pass `next_cursor`
as the next request's `cursor`.

## Completion checks

- [x] Saving or deleting a beneficiary never changes balances or transfer history.
- [x] Another user cannot read or modify a private nickname, profile or alert.
- [x] A closed destination fails transfer validation even when saved earlier.
- [x] Retrying a completed payment creates no duplicate notifications.
- [x] Dashboard totals match filtered ledger entries in INR.
- [x] Opening balance plus signed entries equals closing balance in both file formats.
- [x] Statement downloads reject unrelated users, including those who know the file ID.
