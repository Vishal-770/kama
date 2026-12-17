# Coding guidelines for Kama

These instructions apply throughout the repository. Check for a more specific
`AGENTS.md` in the directories you change. Read the [backend guide](backend/README.md)
before working on the API.

## Before editing

- Run `git status --short` and preserve unrelated work, including untracked files.
- Inspect the affected code and follow existing conventions. Keep changes focused
  on the requested task.
- Keep credentials, local environment files, virtual environments, and generated
  caches out of version control.

## Backend architecture

Use FastAPI with Model–View–Controller (MVC). Follow the existing `health.py`
example. Use the same snake_case filename for a feature across layers.

| Location | What belongs here |
| --- | --- |
| `backend/app/models/` | Domain data and business rules. Keep models independent of FastAPI and HTTP. |
| `backend/app/views/` | Pydantic schemas that define which fields appear in JSON responses. |
| `backend/app/controllers/` | FastAPI routers, request handling, calls to domain logic, and HTTP error handling. |
| `backend/app/main.py` | Application setup and router registration. |

- For JSON endpoints, declare the public response schema with `response_model`.
  Expose only fields intended for clients.
- Register new routers in `main.py` using a descriptive alias such as `items_router`.
- Preserve existing routes, status codes, and response shapes unless the task
  calls for a change. Update the backend guide when conventions or setup change.

## Development commands

Run these commands from `backend/`. The Python requirement and FastAPI entry
point are in `pyproject.toml`.

- Run `uv sync --locked` to install the locked environment.
- Run `uv run fastapi dev` to start the development server.
- Use `uv add <package>` or `uv add --dev <package>` for dependencies. Include
  the resulting `pyproject.toml` and `uv.lock` changes together.

## Verification

Run relevant tests for the affected code. For API changes, check the response
status and body for the changed routes, including applicable error cases.
With the development server running, use these smoke checks from another terminal.

```bash
curl -fsS http://127.0.0.1:8000/health
curl -fsS http://127.0.0.1:8000/openapi.json > /dev/null
```

Expect `/health` to return HTTP 200 with `{"status":"ok"}`. Check new routes
in [the interactive docs](http://127.0.0.1:8000/docs).

Before finishing, review the diff and untracked files. Summarize what changed,
which checks ran, and any checks that could not be completed.
