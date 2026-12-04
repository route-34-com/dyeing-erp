from alembic import context

from app.core.database import get_engine, schema_name


def run_migrations() -> None:
    """Run migrations on the connection given by migrate(), else on the configured database."""
    conn = context.config.attributes.get("connection")
    if conn is not None:
        context.configure(connection=conn, version_table_schema=schema_name())
        with context.begin_transaction():
            context.run_migrations()
        return
    with get_engine().connect() as connection:
        context.configure(connection=connection, version_table_schema=schema_name())
        with context.begin_transaction():
            context.run_migrations()


run_migrations()
