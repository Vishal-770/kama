import asyncio
from logging.config import fileConfig

from alembic import context
from sqlalchemy import Connection

from app import models  # noqa: F401 - register all tables on Base.metadata
from app.database.base import Base
from app.database.session import engine

fileConfig(context.config.config_file_name)


def include_name(name, type_, parent_names):
    if type_ == "schema":
        return name in (None, "public", "truth")
    return True


def migrate(connection: Connection | None = None) -> None:
    context.configure(
        connection=connection,
        url=engine.url,
        target_metadata=Base.metadata,
        compare_server_default=True,
        include_schemas=True,
        include_name=include_name,
        literal_binds=context.is_offline_mode(),
    )
    with context.begin_transaction():
        context.run_migrations()


async def run_online() -> None:
    try:
        async with engine.connect() as connection:
            await connection.run_sync(migrate)
    finally:
        await engine.dispose()


if context.is_offline_mode():
    migrate()
else:
    asyncio.run(run_online())
