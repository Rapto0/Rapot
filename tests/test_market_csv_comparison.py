import pytest

from scripts.compare_market_csv import compare


def test_compares_only_exact_open_times_and_never_invents_volume(tmp_path):
    a, b = tmp_path / "reference.csv", tmp_path / "rapot.csv"
    header = "time,open,high,low,close,Volume,RSI\n"
    rows = [f"2026-01-{i:02d},{i},{i},{i},{i},,100\n" for i in range(1, 18)]
    a.write_text(header + "".join(rows))
    b.write_text(header + "".join(rows[:-1]).replace(",,100", ",,"))
    result = compare(a, b)
    assert result["missing_in_rapot"] == ["2026-01-17"]
    assert result["errors"]["rsi"] == {"compared": 2, "max_abs": 0, "mean_abs": 0}
    assert result["errors"]["volume"]["max_abs"] is None
    b.write_text(header + rows[0] * 2)
    with pytest.raises(ValueError, match="benzersiz"):
        compare(a, b)
