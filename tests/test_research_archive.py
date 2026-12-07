import pytest
from sqlalchemy import inspect

from infrastructure.repositories import research_workspace_repository as saved


def test_saved_research_is_durable_and_owner_scoped():
    payload = {"name": "Portföyüm", "operation": "portfolio", "params": {"positions": []}}
    created = saved.save_workspace("alice", payload)
    assert saved.list_workspaces("alice")[0] == created
    assert saved.list_workspaces("bob") == []
    with pytest.raises(LookupError):
        saved.save_workspace("bob", payload, created["id"])
    with pytest.raises(LookupError):
        saved.delete_workspace("bob", created["id"])
    updated = saved.save_workspace("alice", {**payload, "name": "Yeni ad"}, created["id"])
    assert updated["name"] == "Yeni ad"
    saved.delete_workspace("alice", created["id"])
    assert saved.list_workspaces("alice") == []


def test_research_schema_addition_is_idempotent_and_preserves_existing_rows():
    from db_session import get_engine, init_db
    from models import ResearchWorkspace

    engine = get_engine()
    ResearchWorkspace.__table__.drop(engine)
    with engine.begin() as connection:
        connection.exec_driver_sql("CREATE TABLE legacy_probe (id INTEGER PRIMARY KEY, value TEXT)")
        connection.exec_driver_sql("INSERT INTO legacy_probe VALUES (1, 'preserve-me')")
    before = set(inspect(engine).get_table_names())
    init_db()
    init_db()
    assert set(inspect(engine).get_table_names()) == before | {"research_workspaces"}
    with engine.connect() as connection:
        assert (
            connection.exec_driver_sql("SELECT value FROM legacy_probe").scalar() == "preserve-me"
        )
    payload = {"name": "Kalıcı", "operation": "search", "params": {"query": "THY"}}
    created = saved.save_workspace("schema-owner", payload)
    init_db()
    assert saved.list_workspaces("schema-owner") == [created]
