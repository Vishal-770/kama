# kama

github-ids:
navdeep-r
AKASSH-M
Frank2006x
Vishal-770

## Local PostgreSQL

Run `make db-up` to start PostgreSQL and `make db-shell` to open psql.
If the root `.env` is missing, Make creates it from [`.env.example`](.env.example)
with a random password. Keep `.env` private.

The default connection is `kama@127.0.0.1:5432/kama`. Compose publishes
`POSTGRES_PORT` on loopback only. `POSTGRES_HOST` selects the host for
SQLAlchemy and Alembic. Changing the user, database or password in `.env`
does not change an already initialized PostgreSQL volume.
Run `make db-down` to stop the service and keep the data.

### Clear local data

With the Compose database running and migrated, run `make db-clear CONFIRM=yes`
from the repository root. **This permanently deletes all app data**, including
users, sessions, balances, transactions, audit logs and statements. It resets
generated IDs and keeps the schema, Alembic revision and Docker volume.
The command targets the Compose PostgreSQL service directly.

## Bank schema

With Docker Compose, uv, OpenSSL and Make installed, run `make setup` from
the repository root. This creates a local `.env` if missing, syncs Python
dependencies, starts PostgreSQL and applies pending migrations. Use
`make dev` to run the API and `make help` to list all commands.

Open `make db-shell` and run `\dt` to list tables or `\d accounts` to inspect
the account constraints. See the [backend guide](backend/README.md#database)
for the migration workflow.
