# Phase 3 — Security and payments

[Roadmap](README.md) · [Previous phase](phase-2-everyday-banking.md)

**Goal** — Users can confirm sensitive actions, request money and manage
simulated virtual cards. The routes and tables below are design proposals.
No real card network, external settlement or real-money processing is planned.

## 1. Additional authentication

Keep the existing login sessions and refresh-token rotation. Add a second
factor for enrolled users and require fresh confirmation for sensitive
operations. A transaction PIN is a separate approval secret. A password
and a PIN alone do not establish two independent factors.

| Proposed endpoint | Behavior |
| --- | --- |
| `POST /auth/mfa/enroll` | Begin authenticator enrollment after recent authentication. |
| `POST /auth/mfa/confirm` | Verify the first code before enabling MFA. |
| `POST /auth/mfa/verify` | Complete a pending login challenge before issuing a full session. |
| `POST /auth/mfa/disable` | Require fresh verification and notify the user. |
| `PUT /auth/transaction-pin` | Set or replace the transaction PIN after identity verification. |
| `POST /auth/challenges` | Create a short-lived challenge for a specific action. |
| `POST /auth/challenges/{id}/verify` | Verify the required factor and authorize that action once. |

Proposed records:

- `mfa_credentials` stores the user, factor type, encrypted authenticator
  secret and enrollment state. Store recovery codes as individual hashes.
- `transaction_pins` stores a protected PIN hash, failed attempts and lockout
  state. Never log the PIN or return it to a client.
- `auth_challenges` tracks the user, purpose, session or pending login,
  operation details, expiry, attempt count and consumption time.

Bind transfer approvals to the source, recipient, amount and currency.
Changing any of them requires a new approval. Consume approval in the same
transaction as the operation. A retry with a completed idempotency key
returns its previous outcome without charging again.

Agree on recovery, throttling and lockout behavior before enabling MFA.
Update both clients to handle a pending login challenge before enforcing
it on existing accounts. Device biometrics can unlock local secure storage
where supported. The backend still verifies each protected operation.

## 2. Payment requests

A payment request asks another user to pay. Creating one never moves funds.
The payer selects an owned funding account and explicitly approves payment.

| Proposed endpoint | Behavior |
| --- | --- |
| `POST /payment-requests` | Request a positive amount from a designated payer. |
| `GET /payment-requests`, `GET /payment-requests/{id}` | Show sent or received requests to the participants. |
| `POST /payment-requests/{id}/pay` | Approve and settle an eligible request once. |
| `POST /payment-requests/{id}/decline` | Allow the designated payer to decline. |
| `POST /payment-requests/{id}/cancel` | Allow the requester to cancel a pending request. |

Add `payment_requests` with requester, receiving account, payer, amount,
currency, description, expiry, status and a unique optional transfer reference.
Only pending, unexpired requests can be paid. Lock the request, use the
Phase 1 transfer service and mark it paid in one transaction. A failure must
leave no partial transfer. Notify participants after the outcome is committed.

## 3. Simulated virtual cards

| Proposed endpoint | Behavior |
| --- | --- |
| `POST /cards` | Create a simulation-only card linked to an owned active account. |
| `GET /cards`, `GET /cards/{id}` | Show the owner's masked card details and status. |
| `POST /cards/{id}/freeze`, `POST /cards/{id}/unfreeze` | Temporarily block or restore simulated use. |
| `PATCH /cards/{id}/limits` | Change spending limits after fresh confirmation. |
| `POST /cards/{id}/close` | Permanently disable the card and retain history. |

Add `cards` with a simulated identifier, account reference, display suffix,
status, spending limit and creation time. The linked account holds the
balance. Do not collect real card numbers, security codes or payment
credentials. Define simulated purchase posting separately before enabling
card spending. It must use the same ledger, limits and retry protections.

## Completion checks

- [ ] An enrolled user cannot obtain a full login session before completing MFA.
- [ ] Expired, consumed or altered approvals fail. Recovery and lockout flows are tested.
- [ ] A payment request cannot debit a user without their explicit approval.
- [ ] Concurrent payment and cancellation produce one valid outcome and at most one transfer.
- [ ] Only the owner may manage a card. A closed card cannot be reactivated.
- [ ] Audit events and user alerts contain no PINs, factor secrets or recovery codes.
- [ ] Existing web and mobile login, refresh and revocation tests still pass.
