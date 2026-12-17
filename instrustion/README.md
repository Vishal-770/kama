# Kama banking roadmap

Kama is a simulated bank. The [authentication guide](auth.md) describes the
existing API. Phases 1 and 2 are implemented in the backend. Phase 3 is planned. A table in the
database does not mean its banking endpoints are available yet.

| Phase | What users can do when it ships | New tables |
| --- | --- | --- |
| [1. Core banking](phase-1-core-banking.md) | Open an account, fund it, transfer money, withdraw and verify the ledger | `idempotency_keys`, `audit_logs` |
| [2. Everyday banking](phase-2-everyday-banking.md) | Manage a profile, save recipients, review spending, receive alerts and download statements | `beneficiaries`, `notifications`, `statements` |
| [3. Security and payments](phase-3-security-and-payments.md) | Confirm sensitive actions, request money and manage simulated virtual cards | Proposed security, payment request and card records |

Phase 1 is the banking MVP. Each phase builds on the previous phase's
acceptance checks. Keep account ownership checks, replay protection and
auditing in Phase 1 even though additional authentication comes in Phase 3.

## Existing database

| Table | Question it answers | How it relates to the others |
| --- | --- | --- |
| `users` | Who signed up? | Username identifies the owner of accounts and login sessions. |
| `sessions` | Which devices are signed in? | Each login belongs to a user and has its own expiry and revocation state. |
| `refresh_tokens` | Has this refresh credential already been used? | Stores token digests and usage history for one session. |
| `accounts` | How much money is available now? | Each user can open one INR account. |
| `transfers` | Who sent money to whom? | Connects the sending and receiving accounts with a positive amount. |
| `entries` | Why did this balance change? | Each signed amount affects one account. Phase 1 links entries to the originating transfer. |
| `beneficiaries` | Which recipients have I saved? | Private nickname and destination account link for one user. |
| `notifications` | Which activity alerts have I read? | One alert per recipient and posted entry. |
| `statements` | Which reports can I download? | Private PDF and CSV snapshots for one account and reporting period. |

## Shared decisions

- Follow the [backend MVC conventions](../backend/README.md). Controllers handle
  HTTP, views define public fields and models represent stored data. Put shared
  posting rules in a service so every payment path uses the same checks.
- All proposed routes require an active authenticated session. Derive the
  actor from that session. An account number, UUID or saved recipient never
  grants access by itself.
- Use INR only. Amounts are integer paise, so 20,000 means ₹200.00.
  Clients never choose a currency.
- For future phases, treat the API paths, new columns and table designs as proposals. Before
  each phase, agree on outstanding decisions and document the final request
  and response shapes for web and mobile clients.
