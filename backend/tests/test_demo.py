"""The example data a client sees must look like a real dye house."""
import json
from datetime import datetime, timezone

import pytest

from app.cli import seed
from app.core.database import make_engine
from app.db.rows import rows


@pytest.fixture(scope="module")
def demo(tmp_path_factory):
    """A freshly seeded example database."""
    engine = make_engine(f"sqlite:///{(tmp_path_factory.mktemp('demo') / 'demo.db').as_posix()}")
    seed(engine)
    with engine.connect() as conn:
        yield conn
    engine.dispose()


def parsed(value):
    return json.loads(value) if isinstance(value, str) else value


def moment(value):
    at = value if isinstance(value, datetime) else datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    return at if at.tzinfo else at.replace(tzinfo=timezone.utc)


def dyes_in(recipe):
    dyeing = next((b for b in parsed(recipe["baths"]) if b["name"] == "Dyeing"), {"lines": []})
    return {line["name"]: line["amount"] for line in dyeing["lines"] if line["name"].startswith("Reactive")}


def test_every_stage_has_a_batch(demo):
    busy = {r["stage"] for r in rows(demo, "SELECT stage FROM lots WHERE stage IS NOT NULL")}
    assert busy == {"dyeing", "hydro", "dryer", "cropping", "qc", "packing", "dispatch"}


def test_recipe_uses_the_dyes_of_the_option_the_buyer_picked(demo):
    labs = {r["id"]: r for r in rows(demo, "SELECT * FROM lab_recipes WHERE status = 'Approved'")}
    recipes = [r for r in rows(demo, "SELECT * FROM recipes") if r["lab_id"]]
    assert recipes
    for recipe in recipes:
        lab = labs[recipe["lab_id"]]
        picked = next(o for o in parsed(lab["options"]) if o["letter"] == lab["picked"])
        assert dyes_in(recipe) == {d["name"]: d["percent"] for d in picked["dyes"]}


def test_pale_shades_have_no_black_and_little_dye(demo):
    for recipe in rows(demo, "SELECT * FROM recipes WHERE shade IN ('Peach', 'Pink', 'Sky blue', 'Sand')"):
        dyes = dyes_in(recipe)
        assert "Reactive Black" not in dyes and sum(dyes.values()) < 1


def test_most_steps_finish_inside_the_target(demo):
    steps = rows(demo, "SELECT s.entered_at, s.finished_at, g.target_hours FROM steps s JOIN stages g ON g.key = s.stage "
                       "WHERE s.finished_at IS NOT NULL")
    late = [s for s in steps if (moment(s["finished_at"]) - moment(s["entered_at"])).total_seconds() / 3600 > float(s["target_hours"])]
    assert 0.05 < len(late) / len(steps) < 0.25


def test_a_few_batches_are_late_now(demo):
    waiting = rows(demo, "SELECT s.entered_at, g.target_hours FROM steps s JOIN stages g ON g.key = s.stage WHERE s.finished_at IS NULL")
    hours = [((datetime.now(timezone.utc) - moment(s["entered_at"])).total_seconds() / 3600, float(s["target_hours"])) for s in waiting]
    assert 1 <= sum(spent > target for spent, target in hours) <= 3
