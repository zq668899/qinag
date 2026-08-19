#!/usr/bin/env python3
"""Refresh QQQ / CGDV adjusted daily prices from Yahoo Finance."""

from __future__ import annotations

import json
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "src" / "data" / "prices.json"
UA = {"User-Agent": "Mozilla/5.0 (compatible; qqq-cgdv-trend/1.0)"}
INCEPTION = "2022-02-24"


def fetch_chart(ticker: str, period1: int, period2: int) -> list[dict]:
    url = (
        "https://query1.finance.yahoo.com/v8/finance/chart/"
        f"{ticker}?period1={period1}&period2={period2}"
        "&interval=1d&events=div&includeAdjustedClose=true"
    )
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=30) as response:
        payload = json.loads(response.read().decode())
    result = payload["chart"]["result"][0]
    stamps = result["timestamp"]
    adj = result["indicators"]["adjclose"][0]["adjclose"]
    close = result["indicators"]["quote"][0]["close"]
    rows = []
    for i, ts in enumerate(stamps):
        if adj[i] is None or close[i] is None:
            continue
        day = datetime.fromtimestamp(ts, timezone.utc).strftime("%Y-%m-%d")
        rows.append({"d": day, "adj": round(adj[i], 4), "c": round(close[i], 2)})
    return rows


def main() -> None:
    period1 = int(datetime(2022, 2, 1, tzinfo=timezone.utc).timestamp())
    period2 = int(datetime.now(timezone.utc).timestamp())
    qqq = {row["d"]: row for row in fetch_chart("QQQ", period1, period2)}
    cgdv = {row["d"]: row for row in fetch_chart("CGDV", period1, period2)}
    dates = sorted(set(qqq) | set(cgdv))
    series = []
    for day in dates:
        if day < INCEPTION:
            continue
        row = {"d": day}
        if day in qqq:
            row["qqq"] = {"c": qqq[day]["c"], "adj": qqq[day]["adj"]}
        if day in cgdv:
            row["cgdv"] = {"c": cgdv[day]["c"], "adj": cgdv[day]["adj"]}
        series.append(row)

    payload = {
        "asOf": series[-1]["d"],
        "source": "Yahoo Finance adjusted close (dividends included)",
        "snapshot": {
            "chartDate": "2026-08-01",
            "lastTrade": "2026-07-31",
            "range": ["2023-08-01", "2026-08-01"],
            "qqq": {"price": 687.99, "totalReturn": 82.54},
            "cgdv": {"price": 49.54, "totalReturn": 83.83},
            "note": (
                "Screenshot 3Y endpoint. QQQ last trade is 2026-07-31; "
                "CGDV Yahoo series is missing that session."
            ),
        },
        "tickers": {
            "QQQ": {"name": "Invesco QQQ Trust", "color": "#3B82F6"},
            "CGDV": {"name": "Capital Group Dividend Value ETF", "color": "#EA7A2F"},
        },
        "series": series,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")))
    print(f"wrote {OUT} rows={len(series)} asOf={payload['asOf']}")


if __name__ == "__main__":
    main()
