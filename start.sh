#!/bin/sh
# Starts the Dye House ERP on http://localhost:4700 (builds the screens first if needed).
cd "$(dirname "$0")"
if [ ! -f frontend/dist/index.html ]; then (cd frontend && npm install && npm run build) || exit 1; fi
cd backend && exec .venv/bin/python -m app
