from __future__ import annotations

from typing import List
from datetime import datetime

from fastapi import APIRouter, HTTPException
from sqlmodel import select

from app.db.session import get_session
from app.models.task import Task, TaskCreate, TaskUpdate


router = APIRouter(prefix="/api/tasks", tags=["tasks"])


@router.get("/", response_model=List[Task])
def list_tasks():

    with get_session() as session:
        tasks = session.exec(select(Task).order_by(Task.created_at.desc())).all()
        return tasks


@router.post("/", response_model=Task)
def create_task(payload: TaskCreate):

    with get_session() as session:
        task = Task(**payload.model_dump())
        session.add(task)
        session.commit()
        session.refresh(task)
        return task


@router.get("/{task_id}", response_model=Task)
def get_task(task_id: int):

    with get_session() as session:
        task = session.get(Task, task_id)
        if not task:
            raise HTTPException(status_code=404, detail="Task not found")
        return task


@router.patch("/{task_id}", response_model=Task)
def update_task(task_id: int, payload: TaskUpdate):

    with get_session() as session:
        task = session.get(Task, task_id)
        if not task:
            raise HTTPException(status_code=404, detail="Task not found")
        data = payload.model_dump(exclude_unset=True)
        for k, v in data.items():
            setattr(task, k, v)
        task.updated_at = datetime.utcnow()
        session.add(task)
        session.commit()
        session.refresh(task)
        return task


@router.delete("/{task_id}")
def delete_task(task_id: int):

    with get_session() as session:
        task = session.get(Task, task_id)
        if not task:
            raise HTTPException(status_code=404, detail="Task not found")
        session.delete(task)
        session.commit()
        return {"ok": True}

