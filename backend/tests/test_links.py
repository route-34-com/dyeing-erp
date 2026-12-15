"""Invite and reset links: many people may join from one address, guessing is stopped, bad links are logged."""
from urllib.parse import urlparse

import pytest


def test_many_people_can_join_from_one_address(login, anon):
    m = login("manager")
    for n in range(8):
        link = m.post("/api/users/invite", json={"email": f"p{n}@example.com", "role": "lab"}).json()["link"]
        token = urlparse(link).fragment.removeprefix("t=")
        r = anon.post("/api/auth/accept-invite", json={"token": token, "username": f"p{n}", "password": "longpass1"})
        assert r.status_code == 200, r.text


@pytest.mark.parametrize("path", ["accept-invite", "reset-password"])
def test_guessing_links_is_still_stopped(anon, path):
    body = {"token": "guess", "username": "x1", "password": "longpass1"}
    codes = [anon.post(f"/api/auth/{path}", json=body).status_code for _ in range(6)]
    assert codes == [400] * 5 + [429]


def test_invalid_invite_link_is_logged(login, anon):
    assert anon.post("/api/auth/invite", json={"token": "nope"}).status_code == 400
    entries = login("manager").get("/api/audit", params={"group": "user"}).json()["entries"]
    assert [e["action"] for e in entries] == ["user.invite_link_invalid"]
