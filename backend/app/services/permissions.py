"""Role-based access: one table decides what each team may do; screens, invites and emails read it."""
from app.flow import ROLES

TEAMS = ["office", "lab", "dyeing", "cropping", "dispatch"]
FLOOR = ["dyeing", "cropping", "dispatch"]
ACCESS = {
    "office": ["Enter sales orders with their price, and grey inward", "Keep the customer, supplier, product, employee and machine lists",
               "Open any batch's history"],
    "lab": ["Enter lab recipes and their options, and record the customer's choice"],
    "dyeing": ["See grey stock", "Plan batches and put them on a machine", "Correct the job card and record shade checks and additions"],
    "cropping": ["Check each batch, or fail it back to dyeing"],
    "dispatch": ["Check each batch, or fail it back to dyeing", "Print the delivery challan"],
}

PERMISSIONS = {
    "dashboard.view": ["manager"],
    "board.view": ["manager"],
    "report.view": ["manager"],
    "production.view": ["manager"],
    "lists.view_own": [*FLOOR, "manager"],
    "lists.view_all": ["manager"],
    "lots.view": [*TEAMS, "manager"],
    "lots.create": ["dyeing", "manager"],
    "lots.work": [*FLOOR, "manager"],
    "lots.work_any": ["manager"],
    "lots.move": ["manager"],
    "targets.edit": ["manager"],
    "users.manage": ["manager"],
    "audit.view": ["manager"],
    "settings.manage": ["manager"],
    "masters.view": ["office", "lab", "dyeing", "manager"],
    "masters.edit": ["office", "manager"],
    "orders.view": ["office", "dyeing", "manager"],
    "orders.edit": ["office", "manager"],
    "inwards.view": ["office", "dyeing", "manager"],
    "inwards.edit": ["office", "manager"],
    "labs.view": ["lab", "manager"],
    "labs.edit": ["lab", "manager"],
    "labs.status": ["lab", "manager"],
    "labs.price": ["manager"],
    "prices.view": ["office", "manager"],
    "recipes.view": ["manager"],
    "recipes.pick": ["dyeing", "manager"],
    "recipes.edit": ["manager"],
}


def can(role: str, permission: str) -> bool:
    return role in PERMISSIONS.get(permission, [])


def permissions_for(role: str) -> dict[str, bool]:
    return {p: can(role, p) for p in PERMISSIONS}


def access_lines(role: str) -> list[str]:
    """Describe in plain words what a team can do."""
    if role == "manager":
        return ["See the dashboard, floor board, production report and late report", "Open every team's list and every batch",
                "Enter orders, grey inward, lab recipes, prices and the recipe master", "Plan batches",
                "Start and finish batches at any stage", "Move batches between stages", "Change target times",
                "Invite people and manage accounts", "See the audit trail", "Change settings"]
    floor = ["See their own team's work list", "Open any batch's history",
             f"Start and finish batches at {ROLES[role]}"] if role in FLOOR else []
    return [*floor, *ACCESS.get(role, []), "No access to the board, reports, people or settings"]


def roles() -> list[dict]:
    return [{"key": r, "name": ROLES[r], "access": access_lines(r), "permissions": permissions_for(r)}
            for r in [*TEAMS, "manager"]]
