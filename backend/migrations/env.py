from alembic import context

from app.core.database import get_engine, schema_name


def table_schema(connection):
    """Postgres keeps the version table in the ERP's schema; SQLite has no schemas."""
    return None if connection.dialect.name == "sqlite" else schema_name()


def run_migrations() -> None:
    """Run migrations on the connection given by migrate(), else on the configured database."""
    conn = context.config.attributes.get("connection")
    if conn is not None:
        context.configure(connection=conn, version_table_schema=table_schema(conn))
        with context.begin_transaction():
            context.run_migrations()
        return
    with get_engine().connect() as connection:
        context.configure(connection=connection, version_table_schema=table_schema(connection))
        with context.begin_transaction():
            context.run_migrations()


run_migrations()
