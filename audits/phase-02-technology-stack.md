# Phase 2 — Actual Technology Stack

## Frontend
- React 19.3.1 + React DOM 19.3.1
- Vite 8.3.4 (build: `tsc -b && vite build`)
- React Router DOM 7.18.4
- Tailwind CSS 4.3.3 (@tailwindcss/vite)
- Recharts 3.10.1, lucide-react icons
- oxlint 1.88 (lint), TypeScript 6.0.3

## Backend
- Python 3.12 (Render PYTHON_VERSION), FastAPI 0.115.5, Uvicorn 0.32.1
- SQLAlchemy 2.0.36, psycopg[binary] 3.2.3 (PostgreSQL), sqlite3 (tests/local)
- Groq SDK 1.7.0 (LLM), google-genai 1.16.0 (legacy gemini_service fallback templates)
- OR-Tools 9.12.4544 (budget CP-SAT optimization, guarded with proportional fallback)
- Pydantic 2.10.2 + pydantic-settings 2.6.1, python-dotenv
- Auth: PyJWT 2.8+, bcrypt 4.x, python-multipart
- Alembic 1.14.0 migrations, pytest 8.3.4 + pytest-asyncio 0.24.0

## Deployment
- Frontend: Vercel (vercel.json rewrites /api/* → api/index.py; output frontend/dist)
- Backend: Render (render.yaml, rootDir=backend, alembic upgrade head && uvicorn), healthCheckPath /api/health
- Database: Postgres on Render via DATABASE_URL; SQLite fallback locally

## Verified sources
frontend/package.json, backend/requirements.txt, vercel.json, render.yaml, backend/pyproject.toml
