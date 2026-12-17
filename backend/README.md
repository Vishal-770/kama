# Kama backend

Kama uses **Model–View–Controller (MVC)** to organize its FastAPI backend.
Each feature uses the same filename across layers. For example, the health
endpoint has a `health.py` in each of the three folders.

## Where code belongs

| Layer | Responsibility | Example |
| --- | --- | --- |
| Model | Represent domain data and enforce business rules independently of HTTP. | [`Health`](app/models/health.py) holds the service status. |
| View | Define the public JSON response with a Pydantic schema. | [`HealthResponse`](app/views/health.py) exposes the `status` field. |
| Controller | Define routes, handle HTTP input, call the model, and select the response schema. | [`health()`](app/controllers/health.py) handles `GET /health`. |

[`app/main.py`](app/main.py) creates the FastAPI application and registers
the controllers’ routers.

## How a request moves through MVC

For this JSON API, the view is a response schema. FastAPI uses it to validate
and serialize the data returned by the controller.

1. FastAPI matches `GET /health` to the `health()` controller.
2. The controller creates and returns a `Health` model. Its default status is `"ok"`.
3. FastAPI applies the route’s `response_model=HealthResponse` and sends the client
   `{"status":"ok"}`.

This endpoint confirms the API can respond. It does not check a database or
other dependencies.

## Add a feature

For example, to add `GET /items/{item_id}`:

1. Define `Item` and its business rules in `app/models/items.py`.
2. Define `ItemResponse` in `app/views/items.py`. Include only the fields clients should receive.
3. Create an `APIRouter` in `app/controllers/items.py`. Declare the route with
   `response_model=ItemResponse`, look up the item, and return it. Handle HTTP
   errors such as a missing item here.
4. In `app/main.py`, import the router as `items_router` and register it with
   `app.include_router(items_router)`.
5. Open `/docs` and verify the route, response fields, and error behavior.

## Run locally

With uv installed, run the following from the repository root.

```bash
cd backend
uv run fastapi dev
```

Open the [interactive API docs](http://127.0.0.1:8000/docs) or run
`curl http://127.0.0.1:8000/health` in another terminal.

## Database

Run Make commands from the repository root. The async SQLAlchemy engine uses
asyncpg and reads `POSTGRES_PASSWORD` from the environment or the root `.env`.
The default connection is `kama@127.0.0.1:5432/kama`. Override the client
settings with `POSTGRES_USER`, `POSTGRES_HOST`, `POSTGRES_PORT` or `POSTGRES_DB`
when targeting a separate database.

Each user can own one account per currency. Entries reference one account,
and transfers reference both the source and destination accounts. Amounts and
balances are integers. Inserting a transfer alone does not change balances
or create entries.

Use `get_session` from [session.py](app/database/session.py) as a FastAPI
dependency. Group related writes in a single `async with session.begin():`
transaction. For an interactive query, run `make db-shell` and try

```sql
SELECT owner, currency, balance FROM accounts ORDER BY owner, currency;
```

### Changing the schema

1. Run `make setup` to bring the local database up to date.
2. Edit the SQLAlchemy models and import any new models in `app/models/__init__.py`
   so Alembic discovers them.
3. Run `make migration msg="describe the change"`. Review both functions in
   the generated file under `migrations/versions/` before applying it.
4. Run `make migrate`, then `make check` to compare the schema with the models.
   Commit the migration alongside the model changes.

Use `make current` and `make history` to inspect revisions. Use `make sql` to
preview the full upgrade SQL. Test `make rollback` only on disposable data.
Rolling back the initial revision drops all four bank tables.
