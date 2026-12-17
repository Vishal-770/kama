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
