"""The Done form refuses values that are not real numbers."""
import pytest


@pytest.mark.parametrize("loading", ["banana", "-5", "nan", "99999999999", ""])
def test_done_refuses_bad_weights(login, plan, loading):
    lot, dyer = plan(), login("dyeing")
    assert dyer.post(f"/api/lots/{lot}/done", json={"data": {"operator": "Raju", "loading_kg": loading}}).status_code == 400
    assert dyer.get(f"/api/lots/{lot}").json()["stage"] == "dyeing"


def test_bundles_must_be_whole(login, plan):
    lot, m = plan(), login("manager")
    m.post(f"/api/lots/{lot}/move", json={"stage": "packing"})
    r = m.post(f"/api/lots/{lot}/done", json={"data": {"result": "Pass", "packed_kg": "95.5", "bundles": "2.5"}})
    assert r.status_code == 400 and r.json()["error"].startswith("Bundles")
