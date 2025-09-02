from __future__ import annotations

from typing import Dict

from fastapi import APIRouter
from sqlmodel import select

from app.db.session import get_session
from app.models.task import Task
from app.services.nlp import parse_message


router = APIRouter(prefix="/api", tags=["chat"])


@router.post("/chat")
def chat(payload: Dict[str, str]):

    message = payload.get("message", "").strip()
    if not message:
        return {"reply": "Please type a message."}

    intent = parse_message(message)

    if intent.kind == "create_task" and intent.title:
        with get_session() as session:
            task = Task(title=intent.title, due_date=intent.due_date)
            session.add(task)
            session.commit()
            session.refresh(task)
            return {"reply": f"Added task #{task.id}: {task.title}"}

    if intent.kind == "list_tasks":
        with get_session() as session:
            tasks = session.exec(select(Task).order_by(Task.created_at.desc())).all()
            if not tasks:
                return {"reply": "You have no tasks."}
            lines = [
                f"#{t.id} - {'[x]' if t.completed else '[ ]'} {t.title}" + (f" (due {t.due_date:%Y-%m-%d %H:%M})" if t.due_date else "")
                for t in tasks
            ]
            return {"reply": "\n".join(lines)}

    if intent.kind == "update_task" and intent.task_id is not None:
        with get_session() as session:
            task = session.get(Task, intent.task_id)
            if not task:
                return {"reply": "Task not found."}
            if intent.completed is not None:
                task.completed = intent.completed
            session.add(task)
            session.commit()
            return {"reply": f"Updated task #{task.id}."}

    if intent.kind == "delete_task" and intent.task_id is not None:
        with get_session() as session:
            task = session.get(Task, intent.task_id)
            if not task:
                return {"reply": "Task not found."}
            title = task.title
            session.delete(task)
            session.commit()
            return {"reply": f"Deleted task #{intent.task_id}: {title}"}

    return {"reply": "I can add, list, complete, or delete tasks. Try: 'add Buy milk by tomorrow'"}

