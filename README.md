# Evergreen Fabric Process · Dye House ERP

ERP for a towel dyeing unit, from customer order to delivery.

1. **Office** enters the sales order (shade, Pantone or customer reference; packing, cropping or shearing) and the grey
   received, which can hold several products. Numbers are automatic.
2. **Lab** sees lab recipes only: options A, B, C and the one the buyer picked.
3. The **manager** keeps the recipe master: baths with % of fabric weight or GPL (grams per litre), at 6 litres per kg a bath.
4. The **supervisor** plans a batch onto a machine and runs dyeing, hydro and dryer. Batches queue under each machine. After
   salt and soda the shade check records whether it matches and every addition made.
5. **Cropping & shearing** (when ordered) and **Packing & delivery** check the batch first; a fail goes back to dyeing with a
   new job card number. Done at packing prints the delivery challan.

The manager also has the daily and monthly production report (colour and white units, machines, types, shifts, extra machine
operators), the dashboard, floor board, late report, lists, users & access, audit trail and settings. The production day runs
from 9 am to 9 am.

**Stack:** FastAPI + SQLite or Postgres + Alembic (`backend/`), React + TypeScript + Vite + Tailwind + shadcn (`frontend/`).

## Run locally

```sh
cd backend && uv venv .venv && uv pip install -r requirements.txt   # once
cd .. && ./start.sh                                                  # http://localhost:4700
```

With no `DATABASE_URL` the app uses the committed demo data (`data/mock.db`), copied to `data/dev.db` with its times
moved up to now. Rebuild the demo data with `python -m app.cli mock`. Set `DATABASE_URL=postgresql://…` to use Postgres.

Sign-in checks are off while `AUTH_REQUIRED` is unset: any name signs in as the manager, a team username
(`office`, `lab`, `dyeing` for the supervisor, `cropping`, `dispatch`) as that team. Set `AUTH_REQUIRED=true` for real accounts,
email invites and password resets (SMTP settings in `backend/.env`).

## Load the company's lists

`python -m app.cli load "<folder>"` adds customers and suppliers (with address), chemicals and dyes, warehouses and employees (code,
name and work only) from the company's spreadsheets. Names already there are skipped. Never commit those spreadsheets: they hold
private staff and bank details. Machines are added in the app under Lists.

## Tests

```sh
cd backend && .venv/bin/python -m pytest -q          # SQLite
DATABASE_URL=postgresql://… .venv/bin/python -m pytest -q
```

## Deploy

Vercel deploys every push to `main` (Git connection). GitHub Actions runs the tests on every push and pull request.
Live: https://evergreen.emsworthhospitality.com · https://dyeing-erp.vercel.app · https://evergreen-erp.route34solutions.com
