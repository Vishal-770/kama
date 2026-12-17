import asyncio
from uuid import uuid4

import httpx
from sqlalchemy import delete

from app.database.session import Session, engine
from app.main import app
from app.models import LoginSession, User


def bearer(pair):
    return {"Authorization": "Bearer " + pair["access_token"]}


def test_auth():
    asyncio.run(auth_flow())


async def auth_flow():
    name = "test_" + uuid4().hex
    other = name + "_other"
    password = "a long test password"
    web = {"X-Client-Type": "web"}
    mobile = {"X-Client-Type": "mobile"}
    credentials = {"identifier": name, "password": password}
    transport = httpx.ASGITransport(app=app, client=(name, 1234))
    try:
        async with httpx.AsyncClient(
            transport=transport, base_url="https://localhost"
        ) as c:
            data = {
                "username": name,
                "email": name + "@example.com",
                "password": password,
            }
            bad = await c.post("/auth/register", json={**data, "password": "short"})
            assert bad.status_code == 422 and "short" not in bad.text
            created = await c.post("/auth/register", json=data)
            assert created.status_code == 201 and "password" not in created.text
            assert (await c.post("/auth/register", json=data)).status_code == 409
            assert (await c.get("/auth/me")).status_code == 401
            assert (
                await c.post(
                    "/auth/login",
                    headers=web,
                    json={**credentials, "password": "wrong"},
                )
            ).status_code == 401
            browser = await c.post(
                "/auth/login",
                headers=web,
                json={**credentials, "identifier": data["email"]},
            )
            assert browser.status_code == 200 and "refresh_token" not in browser.json()
            cookie = browser.headers["set-cookie"].lower()
            assert all(s in cookie for s in ["secure", "httponly", "samesite=strict"])
            assert (
                await c.post(
                    "/auth/refresh",
                    headers={**web, "Origin": "https://untrusted.example"},
                )
            ).status_code == 403
            assert (await c.post("/auth/refresh")).status_code == 422
            browser = await c.post("/auth/refresh", headers=web)
            assert browser.status_code == 200
            browser_auth = bearer(browser.json())
            tampered = {"Authorization": browser_auth["Authorization"] + "bad"}
            assert (await c.get("/auth/me", headers=tampered)).status_code == 401

            async def login():
                result = await c.post("/auth/login", headers=mobile, json=credentials)
                assert result.status_code == 200
                return result.json()

            phone = await login()
            sessions = (await c.get("/auth/sessions", headers=browser_auth)).json()
            assert len(sessions) == 2
            assert (
                await c.post(
                    "/auth/register",
                    json={**data, "username": other, "email": other + "@example.com"},
                )
            ).status_code == 201
            stranger = await c.post(
                "/auth/login", headers=mobile, json={**credentials, "identifier": other}
            )
            path = "/auth/sessions/" + sessions[0]["id"]
            assert (
                await c.delete(path, headers=bearer(stranger.json()))
            ).status_code == 404
            assert (await c.delete(path, headers=browser_auth)).status_code == 204
            assert (await c.get("/auth/me", headers=bearer(phone))).status_code == 401

            phone = await login()
            token = {"refresh_token": phone["refresh_token"]}
            rotated = await c.post("/auth/refresh", headers=mobile, json=token)
            assert rotated.status_code == 200
            assert rotated.json()["refresh_token"] != token["refresh_token"]
            assert (
                await c.post("/auth/refresh", headers=mobile, json=token)
            ).status_code == 401
            assert (
                await c.get("/auth/me", headers=bearer(rotated.json()))
            ).status_code == 401
            assert (await c.get("/auth/me", headers=browser_auth)).json()[
                "username"
            ] == name
            assert (
                await c.post("/auth/logout", headers=browser_auth)
            ).status_code == 204
            assert not c.cookies
            phone = await login()
            assert (
                await c.post("/auth/logout-all", headers=bearer(phone))
            ).status_code == 204
            assert (await c.get("/auth/me", headers=bearer(phone))).status_code == 401
            phone = await login()
            second = await login()
            changed = await c.put(
                "/auth/password",
                headers=bearer(phone),
                json={"current_password": password, "new_password": password + " 2"},
            )
            assert changed.status_code == 204
            for pair in (phone, second):
                assert (
                    await c.get("/auth/me", headers=bearer(pair))
                ).status_code == 401
            assert (
                await c.post("/auth/login", headers=mobile, json=credentials)
            ).status_code == 401
            credentials["password"] += " 2"
            await login()
    finally:
        async with Session.begin() as db:
            await db.execute(
                delete(LoginSession).where(LoginSession.username.in_([name, other]))
            )
            await db.execute(delete(User).where(User.username.in_([name, other])))
        await engine.dispose()


def test_rate_limit():
    from app.core.security import rate_limited

    ip = uuid4().hex
    for _ in range(15):
        assert not rate_limited(ip)
    assert rate_limited(ip)
    assert not rate_limited(uuid4().hex)
