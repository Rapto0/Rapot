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


def test_template_edit_checks_revision_owner_and_admin(
    authenticated_api_client, regular_api_client
):
    client = authenticated_api_client
    url = "/research/saved"
    template = {"name": "  Takip  ", "operation": "search", "params": {"symbol": "THYAO"}}
    assert regular_api_client.post(url, json=template).status_code == 403
    response = client.post(url, json=template)
    assert response.status_code == 201
    assert response.headers["Cache-Control"] == "private, no-store"
    original = response.json()
    assert original["name"] == "Takip"

    row_url = f"{url}/{original['id']}"
    edit = {
        **template,
        "name": "Güncel",
        "params": {"positions": [{"symbol": "BTCUSDT", "quantity": 0.25}]},
        "expected_updated_at": original["updated_at"],
    }
    assert regular_api_client.put(row_url, json=edit).status_code == 403
    updated = client.put(row_url, json=edit)
    assert updated.status_code == 200
    assert updated.json()["params"] == edit["params"]
    assert updated.json()["updated_at"] != original["updated_at"]
    assert client.put(row_url, json=edit).status_code == 409
    assert client.get(url).json() == [updated.json()]

    another = saved.save_workspace("another-owner", template)
    assert client.put(f"{url}/{another['id']}", json=edit).status_code == 404
    params = {"expected_updated_at": updated.json()["updated_at"]}
    assert regular_api_client.delete(row_url, params=params).status_code == 403
    assert client.delete(f"{url}/{another['id']}", params=params).status_code == 404
    assert saved.list_workspaces("another-owner") == [another]
    assert (
        client.delete(row_url, params={"expected_updated_at": original["updated_at"]}).status_code
        == 409
    )
    assert client.get(url).json() == [updated.json()]
    assert client.delete(row_url, params=params).json() == updated.json()
    assert client.get(url).json() == []
    assert client.delete(row_url, params=params).status_code == 404


def test_template_import_is_atomic_and_creates_distinct_copies(
    authenticated_api_client, regular_api_client
):
    client = authenticated_api_client
    url = "/research/saved/import"
    template = {"name": "Portföy", "operation": "portfolio", "params": {"positions": []}}
    payload = {"templates": [template, template]}
    assert regular_api_client.post(url, json=payload).status_code == 403
    response = client.post(url, json=payload)
    assert response.status_code == 201
    items = response.json()
    assert len({item["id"] for item in items}) == 2
    assert all(item["params"] == template["params"] for item in items)

    invalid = {**template, "params": {"inputs": [{"session_sign": "example"}]}}
    response = client.post(url, json={"templates": [template, invalid]})
    assert response.status_code == 422
    assert "example" not in response.text
    assert client.post(url, json={"templates": [{**template, "params": []}]}).status_code == 422
    assert len(client.get("/research/saved").json()) == 2

    saved.import_workspaces("admin", [template] * (saved.WORKSPACE_LIMIT - 3))
    assert client.post(url, json=payload).status_code == 409
    assert len(client.get("/research/saved").json()) == saved.WORKSPACE_LIMIT - 1


def test_research_rejects_numbers_that_cannot_round_trip(authenticated_api_client):
    response = authenticated_api_client.post(
        "/research/saved",
        content='{"name":"Takip","operation":"search","params":{"value":1e400}}',
        headers={"Content-Type": "application/json"},
    )
    assert response.status_code == 422
    assert authenticated_api_client.get("/research/saved").json() == []
