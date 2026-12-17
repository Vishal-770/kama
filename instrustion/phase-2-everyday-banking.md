# Phase 2 — Everyday banking

[Roadmap](README.md) · [Previous phase](phase-1-core-banking.md) · [Next phase](phase-3-security-and-payments.md)

**Goal** — Users can find a frequent recipient, understand their spending
and download a statement that agrees with the ledger. Begin after Phase 1
can post and reconcile transactions reliably.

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
| `POST /beneficiaries` | Save a verified destination account and a private nickname. |
| `GET /beneficiaries`, `GET /beneficiaries/{id}` | List or inspect the caller's saved recipients. |
| `PATCH /beneficiaries/{id}` | Rename a saved recipient. Require a new confirmation to change the destination. |
| `DELETE /beneficiaries/{id}` | Remove the saved link only. |

Extend `users` with full name, phone number, avatar reference and update time.
Add `beneficiaries` with an ID, owner, recipient account ID, nickname and
creation time. Prevent duplicate owner and recipient account pairs.

Use Phase 1 recipient lookup before saving. When sending money, show the
actual recipient and masked account number alongside the nickname. Recheck
that the account is active in the transfer service.

## 2. Dashboard and spending

| Endpoint | Behavior |
| --- | --- |
| `GET /dashboard` | Return owned accounts, INR balances and recent entries. |
| `GET /dashboard/cashflow` | Summarize incoming and outgoing INR amounts by period. |
| `GET /dashboard/spending` | Group outgoing entries by category for the selected period. |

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

Show payment alerts only for committed transactions. A successful transfer
creates separate sender and recipient alerts. Keep internal audit details
private. A notification delivery failure must never repeat a transfer.

## 4. Statements

Add `statements` to track generated files by account, period, format,
generation status, private storage reference and creation time. Keep the
ledger as the source for every statement.

| Endpoint | Behavior |
| --- | --- |
| `POST /accounts/{id}/statements` | Request a statement for a date range in PDF or CSV. |
| `GET /accounts/{id}/statements` | List previous requests and generation status. |
| `GET /statements/{id}/download` | Recheck ownership and return a ready statement. |

Include currency, opening balance, itemized debits and credits, and closing
balance. Define one timezone and consistent period boundaries for statements
and dashboard totals. Protect spreadsheet exports from formula injection in
user-entered descriptions.

## Completion checks

- [ ] Saving or deleting a beneficiary never changes balances or transfer history.
- [ ] Another user cannot read or modify a private nickname, profile or alert.
- [ ] A closed destination fails transfer validation even when saved earlier.
- [ ] Retrying a completed payment creates no duplicate notifications.
- [ ] Dashboard totals match filtered ledger entries in INR.
- [ ] Opening balance plus signed entries equals closing balance in both file formats.
- [ ] Statement downloads reject unrelated users, including those who know the file ID.

Before implementation, choose reporting timezone, statement retention,
file storage and the supported avatar formats.
