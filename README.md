AI Task Assistant

FastAPI-based interactive personal assistant to manage tasks. Provides:

- Task CRUD API powered by SQLite (via SQLModel)
- Simple rule-based NLP to parse chat messages (add/list/complete/delete)
- Minimal web UI (chat + task list)

Requirements

- Python 3.13 (or system Python 3 with venv support)
- Debian/Ubuntu: python3.13-venv (or python3-venv)

Setup

```bash
sudo apt-get update -y && sudo apt-get install -y python3.13-venv python3-pip
python3 -m venv .venv
source .venv/bin/activate
pip install --upgrade pip
pip install -r requirements.txt
```

Run

```bash
. .venv/bin/activate
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

Open http://localhost:8000 for the UI.

API

- GET /api/tasks — list tasks
- POST /api/tasks — create task
- PATCH /api/tasks/{id} — update task
- DELETE /api/tasks/{id} — delete task
- POST /api/chat — chat with assistant; JSON: { "message": "add Buy milk by tomorrow" }

Notes

- Data stored in app.db at project root.
- CORS is open for simplicity; restrict in production.
# 1