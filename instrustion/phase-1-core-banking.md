# Phase 1 — Core banking

[Roadmap](README.md) · [Next phase](phase-2-everyday-banking.md)

**Goal** — Two authenticated users can move simulated funds between accounts
and explain every change in their balances. Start with the existing
[auth endpoints](auth.md#4-http-contract) and six database tables.

## 1. Account lifecycle

| Endpoint | Behavior |
| --- | --- |
| `POST /accounts` | Accept an optional nickname. Create a zero-balance INR account for the caller and generate its public account number. |
| `GET /accounts` | List only the caller's accounts. |
| `GET /accounts/{id}` | Show account number, nickname, currency, status, balance and creation time. |
| `GET /accounts/{id}/balance` | Return the current balance and currency for one owned account. |
| `PATCH /accounts/{id}` | Change the nickname only. |
| `POST /accounts/{id}/close` | Lock the account, require a zero balance and retain its history. |
| `GET /users/{username}/recipient` | Resolve an exact username to an eligible recipient. Return only the public details needed to confirm the recipient. |

Extend `accounts` with a unique public account number, nickname, status and
update time. Keep the existing owner and currency uniqueness constraint.
A closed account stays on file. Reopening and replacement accounts are unavailable. Rate-limit
recipient lookup and never expose balances, private contacts or login data.

## 2. Money movement

| Endpoint | Behavior |
| --- | --- |
| `POST /deposits`, `GET /deposits` | Add simulated funds within configured limits and list the caller's deposits. |
| `POST /withdrawals`, `GET /withdrawals` | Deduct available funds and list the caller's withdrawals. |
| `POST /transfers/preview` | Validate a proposed transfer and show the recipient, amount and currency. A preview does not reserve funds. |
| `POST /transfers` | Revalidate and post a transfer between two active accounts in INR. |
| `GET /transfers`, `GET /transfers/{id}` | Show transfers involving an owned account. Restrict details to participants. |

Deposits and withdrawals take an owned account ID and a positive amount.
Transfers take source and destination account IDs, a positive amount and
an optional description. Reject self-transfers to the same account,
overdrafts and amounts outside storage limits.
Only the simulator may create funds through deposits.

### Records to add or extend

| Table | Purpose and fields |
| --- | --- |
| `entries` | Preserve each debit or credit. Add category, description, balance after posting and a nullable transfer reference. Standalone deposits and withdrawals have no transfer reference. |
| `transfers` | Record the payment shared by both accounts. Add a unique public reference, currency, description and status. |
| `idempotency_keys` | Prevent duplicate postings after retries. Store actor, operation, key, request fingerprint, outcome and resulting record reference. Enforce uniqueness across actor, operation and key. |
| `audit_logs` | Explain who attempted an action, when, on which resource and with what outcome. Keep credentials, tokens and sensitive request bodies out of these records. |

Review existing rows before enforcing new constraints. Preserve historical
balances and flag entries that cannot reliably be linked to a transfer.
Do not infer transfer pairs solely from matching amounts.

### Posting rules

1. Require an `Idempotency-Key` for deposits, withdrawals and transfers.
   Clients generate one per intended payment and reuse it on retries.
   A repeated matching request returns the original outcome. Reusing the
   key with different inputs returns a conflict.
2. In one database transaction, reserve the key and lock affected accounts
   in ascending ID order. Concurrent retries must wait for the first
   outcome or be told to retry with the same key.
3. Check source ownership, account statuses, currency, amount and available
   balance while holding the locks. Repeat checks even after a preview.
4. Write the transfer if applicable, signed entries, updated balances,
   successful audit event and idempotency result. Commit them together.
5. On failure, roll back all financial changes. Record rejected attempts
   separately where needed. Correct posted mistakes with compensating
   entries. Never edit or delete a posted entry.

## 3. History and reconciliation

| Endpoint | Behavior |
| --- | --- |
| `GET /transactions` | List entries for all owned accounts. |
| `GET /accounts/{id}/transactions` | Restrict history to one owned account. |
| `GET /transactions/{id}` | Show one entry and its related payment reference, if any. |

Support account, debit or credit, category and date filters. Order newest
first with a stable ID tie-breaker. Return items, a next cursor and a
flag indicating whether more results exist.

### Example acceptance scenario

Frank starts with ₹1,000 and Alice with ₹500 from simulated deposits.
Frank sends ₹200 to Alice. One transfer links a −20,000 paise entry for
Frank and a +20,000 paise entry for Alice. Balances become ₹800 and ₹700.
A network retry with the same key returns the original receipt. Both
balances and the number of entries stay unchanged.

## Completion checks

- [x] Verify the example above, including a simultaneous duplicate request.
- [x] Race two withdrawals that exceed the combined available funds. Only one succeeds.
- [x] Force failure between debit and credit. Neither balance changes.
- [x] Confirm users cannot inspect or debit someone else's account.
- [x] Reject closed-account postings and closure with a nonzero balance.
- [x] Reconcile each zero-opening account against its signed entries.
- [x] Validate migrations, rollback on disposable data and local backend build and test commands.

## Client contract

Send a bearer token on every request. Use integer paise. Currency is always
INR and is read-only. Never include a currency selector. Send no body or
an optional nickname when opening an account. The recipient lookup takes
only the username and returns the username, account ID and INR code.

A successful create or posting returns 201. A missing or inaccessible
resource returns 404. Closed accounts, insufficient balance, duplicate
accounts and conflicting retry keys return 409. Invalid payloads return
422. Recipient lookup is limited to 15 requests per minute per signed-in
username per API process.

For deposits and withdrawals send `account_id` and `amount`. For transfers
and previews send `from_account_id`, `to_account_id`, `amount` and optionally
`description`. Send a unique `Idempotency-Key` header (1–128 visible ASCII
characters, preferably a UUID) on each new posting. Keep the same key and
payload on retries. Accepted postings and business rejections are retained
without automatic expiry. A new attempt after a rejection needs a new key.

The default per-deposit limit is ₹10,000. Set `SIMULATOR_DEPOSIT_LIMIT` in
paise to change it. Zero disables funding. This is simulated money only.

Lists of transactions, transfers, deposits and withdrawals return `items`,
`next_cursor` and `has_more`. Pass `limit` (default 20, maximum 100) and
the previous `next_cursor` as `cursor`. Keep filters unchanged across pages.
Transaction history supports `type` (credit or debit), `category` (deposit,
withdrawal, transfer or legacy), inclusive UTC dates `from_date` and
`to_date`, and `account_id` on the global route.
