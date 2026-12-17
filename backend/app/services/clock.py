from __future__ import annotations

import hashlib
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Job

JobHandler = Callable[[AsyncSession, dict[str, Any]], Awaitable[None]]


class ClockService:
    """Deterministic clock supporting real UTC or simulated time."""

    def __init__(self) -> None:
        self._simulated: datetime | None = None
        self._handlers: dict[str, JobHandler] = {}

    def is_simulated(self) -> bool:
        return self._simulated is not None

    def now(self) -> datetime:
        if self._simulated is not None:
            return self._simulated
        return datetime.now(UTC)

    def set_simulated(self, ts: datetime) -> datetime:
        self._simulated = ts if ts.tzinfo else ts.replace(tzinfo=UTC)
        return self._simulated

    def reset_real(self) -> None:
        self._simulated = None

    def register_handler(self, job_type: str, handler: JobHandler) -> None:
        self._handlers[job_type] = handler

    async def schedule_job(
        self,
        db: AsyncSession,
        job_type: str,
        due_at: datetime,
        payload: dict[str, Any],
        *,
        job_id: str | None = None,
    ) -> Job:
        due = due_at if due_at.tzinfo else due_at.replace(tzinfo=UTC)
        jid = job_id or (
            "job_"
            + hashlib.sha256(
                f"{job_type}:{due.isoformat()}:{sorted(payload.items())}".encode()
            ).hexdigest()[:20]
        )
        existing = await db.get(Job, jid)
        if existing:
            return existing
        job = Job(
            id=jid,
            job_type=job_type,
            due_at=due,
            payload=payload,
            status="pending",
            attempts=0,
            created_at=self.now(),
        )
        db.add(job)
        await db.flush()
        return job

    async def advance(
        self, db: AsyncSession, *, days: int = 0, hours: int = 0, minutes: int = 0
    ) -> dict[str, Any]:
        if self._simulated is None:
            self._simulated = datetime.now(UTC)
        target = self._simulated + timedelta(days=days, hours=hours, minutes=minutes)
        executed = 0
        failed = 0

        while True:
            due_jobs = list(
                await db.scalars(
                    select(Job)
                    .where(Job.status == "pending", Job.due_at <= target)
                    .order_by(Job.due_at.asc(), Job.id.asc())
                    .with_for_update()
                )
            )
            if not due_jobs:
                break
            progressed = False
            for job in due_jobs:
                self._simulated = max(self._simulated, job.due_at)
                handler = self._handlers.get(job.job_type)
                job.attempts += 1
                if handler is None:
                    job.status = "completed"
                    job.completed_at = self._simulated
                    executed += 1
                    progressed = True
                    continue
                try:
                    async with db.begin_nested():
                        await handler(db, job.payload)
                    job.status = "completed"
                    job.completed_at = self._simulated
                    executed += 1
                    progressed = True
                except Exception as exc:
                    job.last_error = str(exc)[:255]
                    if job.attempts >= 3:
                        job.status = "failed"
                    failed += 1
            if not progressed:
                break

        self._simulated = target
        await db.commit()
        return {
            "clock_utc": self._simulated.isoformat(),
            "executed_jobs": executed,
            "failed_jobs": failed,
        }


clock = ClockService()
