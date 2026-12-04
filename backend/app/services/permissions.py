"""Role-based access: one table decides what each team may do; screens, invites and emails read it."""
from app.flow import ROLES

TEAMS = ["stores", "lab", "dyeing", "finishing", "qc", "dispatch"]
STAGE_OF = {"stores": "Grey inward", "lab": "Lab · shade recipe", "dyeing": "Dyeing", "finishing": "Finishing",
            "qc": "Quality check", "dispatch": "Packing & dispatch"}

PERMISSIONS = {
    "dashboard.view": ["manager"],
    "board.view": ["manager"],
    "report.view": ["manager"],
    "lists.view_own": [*TEAMS, "manager"],
    "lists.view_all": ["manager"],
    "lots.view": [*TEAMS, "manager"],
    "lots.create": ["stores", "manager"],
    "lots.work": [*TEAMS, "manager"],
    "lots.work_any": ["manager"],
    "lots.move": ["manager"],
    "targets.edit": ["manager"],
    "users.manage": ["manager"],
    "audit.view": ["manager"],
    "settings.manage": ["manager"],
}


def can(role: str, permission: str) -> bool:
    return role in PERMISSIONS.get(permission, [])


def permissions_for(role: str) -> dict[str, bool]:
    return {p: can(role, p) for p in PERMISSIONS}


def access_lines(role: str) -> list[str]:
    """Describe in plain words what a team can do."""
    if role == "manager":
        return ["See the dashboard, floor board and late report", "Open every team's list and every lot",
                "Register new lots", "Start and finish lots at any stage", "Move lots between stages",
                "Change target times", "Invite people and manage accounts", "See the audit trail",
                "Change settings"]
    lines = ["See their own team's work list", "Open any lot's history",
             f"Start and finish lots at {STAGE_OF[role]}"]
    if can(role, "lots.create"):
        lines.insert(1, "Register new lots (grey fabric in)")
    if role == "qc":
        lines.append("Pass lots, or fail them back to Dyeing for a re-dye")
    lines.append("No access to the board, reports, people or settings")
    return lines


def roles() -> list[dict]:
    return [{"key": r, "name": ROLES[r], "access": access_lines(r), "permissions": permissions_for(r)}
            for r in [*TEAMS, "manager"]]
