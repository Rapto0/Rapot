import json

import ai_analyst
import api.main as api_main


def _build_report() -> dict:
    return {
        "symbol": "THYAO",
        "market_type": "BIST",
        "strategy": "HUNTER",
        "indicator_order": ["RSI", "MACD"],
        "indicator_labels": {"RSI": "RSI (14)", "MACD": "MACD"},
        "generated_at": "2026-02-28T12:00:00Z",
        "timeframes": [
            {
                "code": "1D",
                "label": "GUNLUK",
                "available": True,
                "signal_status": "AL",
                "reason": None,
                "price": 307.5,
                "date": "2026-02-27",
                "active_indicators": "15/15",
                "primary_score": "2/7",
                "primary_score_label": "Dip Skoru",
                "secondary_score": "1/10",
                "secondary_score_label": "Tepe Skoru",
                "raw_score": None,
                "indicators": {"RSI": 45.23, "MACD": 2.3386},
            },
            {
                "code": "W-FRI",
                "label": "1 HAFTALIK",
                "available": True,
                "signal_status": "NOTR",
                "reason": None,
                "price": 307.5,
                "date": "2026-02-27",
                "active_indicators": "15/15",
                "primary_score": "0/7",
                "primary_score_label": "Dip Skoru",
                "secondary_score": "4/10",
                "secondary_score_label": "Tepe Skoru",
                "raw_score": None,
                "indicators": {"RSI": 53.05, "MACD": 6.2922},
            },
        ],
    }


def _analysis_json() -> str:
    return json.dumps(
        {
            "sentiment_score": 64,
            "sentiment_label": "AL",
            "confidence_score": 71,
            "risk_level": "Orta",
            "summary": ["Momentum destekliyor", "Haftalik teyit zayif"],
            "explanation": "Teknik gorunum kontrollu pozitif.",
            "technical_view": {
                "bias": "AL",
                "strength": 64,
                "conflicts": ["Haftalik momentum tam teyit vermiyor."],
            },
            "news_view": {
                "bias": "NOTR",
                "strength": 40,
                "headline_count": 2,
            },
            "key_levels": {
                "support": ["302.5", "298.0"],
                "resistance": ["312.0", "318.5"],
            },
            "provider": "gemini",
            "model": "gemini-2.5-flash",
            "backend": "google.genai",
            "prompt_version": "v4-neutral-rule-context",
        }
    )


def test_market_analysis_endpoint_uses_selected_timeframe_and_saves_success(
    monkeypatch, authenticated_api_client
):
    captured: dict = {}

    def fake_inspect_strategy(symbol: str, strategy: str, market_type: str | None = None):
        captured["inspect_args"] = {
            "symbol": symbol,
            "strategy": strategy,
            "market_type": market_type,
        }
        return _build_report()

    def fake_analyze_with_gemini(**kwargs):
        captured["analysis_args"] = kwargs
        return _analysis_json()

    monkeypatch.setattr(api_main, "inspect_strategy", fake_inspect_strategy)
    monkeypatch.setattr("ai_analyst.analyze_with_gemini", fake_analyze_with_gemini)

    client = authenticated_api_client
    response = client.get(
        "/api/market/analysis",
        params={"symbol": "THYAO", "strategy": "HUNTER", "timeframe": "1D"},
    )

    assert response.status_code == 200
    payload = response.json()

    assert captured["inspect_args"]["market_type"] is None
    assert captured["analysis_args"]["save_to_db"] is True
    assert captured["analysis_args"]["technical_data"]["trigger_rule"] == ["1D"]
    assert [
        item["code"] for item in captured["analysis_args"]["technical_data"]["matched_timeframes"]
    ] == ["1D"]
    assert payload["timeframe"] == "1D"
    assert payload["inspection"]["timeframes"][0]["code"] == "1D"
    assert len(payload["inspection"]["timeframes"]) == 1
    assert payload["structured_analysis"]["sentiment_label"] == "AL"


def test_market_analysis_endpoint_returns_all_timeframes_for_default_mode(
    monkeypatch, authenticated_api_client
):
    def fake_inspect_strategy(symbol: str, strategy: str, market_type: str | None = None):
        return _build_report()

    def fake_analyze_with_gemini(**kwargs):
        return _analysis_json()

    monkeypatch.setattr(api_main, "inspect_strategy", fake_inspect_strategy)
    monkeypatch.setattr("ai_analyst.analyze_with_gemini", fake_analyze_with_gemini)

    client = authenticated_api_client
    response = client.get(
        "/api/market/analysis",
        params={"symbol": "THYAO", "strategy": "HUNTER", "market_type": "BIST"},
    )

    assert response.status_code == 200
    payload = response.json()
    assert payload["timeframe"] == "ALL"
    assert len(payload["inspection"]["timeframes"]) == 2
    assert payload["inspection"]["timeframes"][0]["code"] == "1D"
    assert payload["inspection"]["timeframes"][1]["code"] == "W-FRI"


def test_manual_ai_analysis_archives_success_and_excludes_generation_error(
    monkeypatch, authenticated_api_client
):
    monkeypatch.setattr(api_main, "inspect_strategy", lambda **_: _build_report())
    monkeypatch.setattr(ai_analyst.settings, "ai_enabled", True)
    monkeypatch.setattr(ai_analyst.settings, "ai_provider", "gemini")
    monkeypatch.setattr(ai_analyst.settings, "ai_enable_fallback", False)
    monkeypatch.setattr(ai_analyst.settings, "gemini_api_key", "test-key")
    monkeypatch.setattr(ai_analyst, "gemini_client", object())
    monkeypatch.setattr(ai_analyst, "_ensure_gemini_backend", lambda: ("test-key", "google.genai"))
    monkeypatch.setattr(ai_analyst, "_generate_model_response", lambda *_: _analysis_json())
    client = authenticated_api_client
    assert client.get("/analyses").json() == []

    request = {"symbol": "THYAO", "strategy": "HUNTER", "timeframe": "1D"}
    assert client.get("/market/analysis", params=request).status_code == 200
    archive = client.get("/analyses").json()
    assert len(archive) == 1
    assert archive[0]["symbol"] == "THYAO"
    detail = client.get(f"/analyses/{archive[0]['id']}")
    assert detail.status_code == 200
    archived = detail.json()
    assert archived["structured_analysis"]["confidence_score"] == 71
    assert archived["structured_analysis"]["key_levels"]["support"] == ["302.5", "298.0"]
    assert [row["code"] for row in archived["archived_timeframes"]] == ["1D"]
    assert archived["created_at"].endswith("+00:00")

    monkeypatch.setattr(ai_analyst, "_generate_model_response", lambda *_: "invalid model response")
    failed = client.get("/market/analysis", params=request)
    assert failed.status_code == 200
    assert failed.json()["structured_analysis"]["error_code"]
    assert client.get("/analyses").json() == archive


def test_archive_detail_keeps_legacy_text_and_filters_before_limit(
    monkeypatch, authenticated_api_client
):
    from datetime import datetime

    from db_session import get_session
    from models import AIAnalysis, Signal

    def no_model(**_):
        raise AssertionError("Reading archives does not run model generation")

    monkeypatch.setattr("ai_analyst.analyze_with_gemini", no_model)
    with get_session() as session:
        signal = Signal(
            symbol="THYAO",
            market_type="BIST",
            strategy="HUNTER",
            signal_type="AL",
            timeframe="1D",
            price=100,
        )
        session.add(signal)
        session.flush()
        session.add_all(
            [
                AIAnalysis(
                    symbol="THYAO",
                    market_type="BIST",
                    analysis_text="Satır 1\n\nSatır 2",
                    created_at=datetime(2026, 1, 1),
                ),
                AIAnalysis(
                    symbol="THYAO",
                    market_type="BIST",
                    analysis_text="Bağlı kayıt",
                    signal_id=signal.id,
                    created_at=datetime(2026, 1, 2),
                ),
            ]
        )

    client = authenticated_api_client
    assert client.get("/analyses?limit=1").json()[0]["signal_id"] is not None
    manual = client.get("/analyses?manual_only=true&limit=1").json()
    assert len(manual) == 1 and manual[0]["signal_id"] is None
    record = client.get(f"/analyses/{manual[0]['id']}").json()
    assert record["analysis_text"] == "Satır 1\n\nSatır 2"
    assert record["structured_analysis"] is None
    assert record["archived_timeframes"] == []
    assert record["confidence_score"] is None
