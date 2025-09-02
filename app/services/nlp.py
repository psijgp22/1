from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from typing import Optional

from dateutil import parser as date_parser


@dataclass
class Intent:
    kind: str
    title: Optional[str] = None
    due_date: Optional[datetime] = None
    task_id: Optional[int] = None
    completed: Optional[bool] = None


def parse_message(message: str) -> Intent:

    text = message.strip().lower()

    if text.startswith("add ") or text.startswith("create ") or text.startswith("new "):
        title = message.split(" ", 1)[1].strip()
        due = _extract_due_date(message)
        return Intent(kind="create_task", title=title, due_date=due)

    if text.startswith("complete ") or text.startswith("finish ") or text.startswith("done "):
        maybe_id = _extract_int(message)
        if maybe_id is not None:
            return Intent(kind="update_task", task_id=maybe_id, completed=True)

    if text.startswith("delete ") or text.startswith("remove "):
        maybe_id = _extract_int(message)
        if maybe_id is not None:
            return Intent(kind="delete_task", task_id=maybe_id)

    if text.startswith("list") or text.startswith("show"):
        return Intent(kind="list_tasks")

    # fallback: treat the whole message as a task title, try to parse due date
    due = _extract_due_date(message)
    return Intent(kind="create_task", title=message, due_date=due)


def _extract_int(text: str) -> Optional[int]:

    for token in text.split():
        if token.isdigit():
            return int(token)
    return None


def _extract_due_date(text: str) -> Optional[datetime]:

    keywords = ["by ", "due ", "tomorrow", "today", "next "]
    if not any(k in text.lower() for k in keywords):
        return None
    try:
        return date_parser.parse(text, fuzzy=True, default=datetime.utcnow())
    except Exception:
        return None

