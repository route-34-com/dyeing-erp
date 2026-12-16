"""Sign-in with real accounts: cookie session, /api/me, lockout, sign-out."""


def test_login_sets_cookie_and_me(anon):
    r = anon.post("/api/login", json={"username": "manager", "password": "secret123"})
    assert r.status_code == 200, r.text
    assert "dye_session" in anon.cookies
    me = anon.get("/api/me").json()
    assert me["role"] == "manager" and me["username"] == "manager" and "password_hash" not in me


def test_login_by_email_any_case(anon):
    assert anon.post("/api/login", json={"username": "Lab@Test.Local", "password": "secret123"}).status_code == 200
    assert anon.get("/api/me").json()["role"] == "lab"


def test_wrong_password_locks_after_five(anon):
    for _ in range(5):
        r = anon.post("/api/login", json={"username": "office", "password": "nope-nope"})
        assert r.status_code == 401 and r.json()["error"] == "Wrong username or password"
    r = anon.post("/api/login", json={"username": "office", "password": "secret123"})
    assert r.status_code == 429 and "Too many wrong attempts" in r.json()["error"]


def test_me_needs_sign_in_and_logout_ends_it(anon, login):
    assert anon.get("/api/me").status_code == 401
    c = login("dyeing")
    assert c.post("/api/logout").status_code == 200
    assert c.get("/api/me").status_code == 401


def test_session_is_signed_jwt_and_revocable(login):
    import jwt

    from app.auth.sessions import jwt_secret
    from app.core.database import get_engine
    from app.db.rows import run

    c = login("cropping")
    claims = jwt.decode(c.cookies["dye_session"], jwt_secret(), algorithms=["HS256"])
    assert claims["sub"] == str(c.get("/api/me").json()["id"]) and claims["exp"] > claims["iat"]
    c.cookies.set("dye_session", c.cookies["dye_session"][:-2] + "xx")
    assert c.get("/api/me").status_code == 401
    c2 = login("cropping")
    with get_engine().connect() as conn, conn.begin():
        run(conn, "UPDATE people SET session_version = session_version + 1 WHERE username = 'cropping'")
    assert c2.get("/api/me").status_code == 401


def test_open_sign_in_when_auth_is_off(anon, monkeypatch):
    from app.core.config import get_settings

    monkeypatch.setattr(get_settings(), "auth_required", False)
    assert anon.get("/api/meta").json()["auth_required"] is False
    assert anon.post("/api/login", json={"username": "anything at all", "password": ""}).status_code == 200
    assert anon.get("/api/me").json()["role"] == "manager"
    assert anon.post("/api/login", json={"username": "dyeing", "password": "x"}).status_code == 200
    assert anon.get("/api/me").json()["role"] == "dyeing"
