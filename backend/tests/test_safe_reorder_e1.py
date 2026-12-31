from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import httpx

from tests.conftest import (
    COINGECKO_BASE_URL,
    YAHOO_BASE_URL,
    make_client,
    make_coingecko_chart_payload,
    make_yahoo_chart_payload,
)


def _mock_basic_assets(router) -> None:
    for sym in ("AAPL", "MSFT", "NVDA"):
        router.get(f"{YAHOO_BASE_URL}/v8/finance/chart/{sym}").mock(
            return_value=httpx.Response(200, json=make_yahoo_chart_payload(sym, 100.0, 105.0))
        )
    router.get(f"{COINGECKO_BASE_URL}/coins/bitcoin/market_chart").mock(
        return_value=httpx.Response(200, json=make_coingecko_chart_payload(50000.0, 51000.0))
    )


def test_e1_reorder_with_stale_version_after_concurrent_add_returns_409_and_preserves_new_item(
    tmp_path: Path,
) -> None:
    with make_client(tmp_path) as (client, _, router):
        _mock_basic_assets(router)
        wl_id = client.post("/watchlists", json={"name": "Shared"}).json()["id"]

        item_a = client.post(
            f"/watchlists/{wl_id}/items",
            json={"asset_type": "stock", "provider_id": "AAPL"},
        ).json()
        item_b = client.post(
            f"/watchlists/{wl_id}/items",
            json={"asset_type": "stock", "provider_id": "MSFT"},
        ).json()

        phone_a_view = client.get(f"/watchlists/{wl_id}").json()
        assert phone_a_view["version"] == 3

        # Phone B adds a third item while Phone A still holds version 3
        item_c = client.post(
            f"/watchlists/{wl_id}/items",
            json={"asset_type": "crypto", "provider_id": "bitcoin", "symbol": "BTC", "name": "Bitcoin"},
        ).json()
        assert item_c["watchlist_version"] == 4

        # Phone A submits stale reorder [B, A] based on version 3
        stale_resp = client.put(
            f"/watchlists/{wl_id}/order",
            json={"expected_version": 3, "item_ids": [item_b["id"], item_a["id"]]},
        )
        assert stale_resp.status_code == 409

        # Even if Phone A guessed version 4 with a stale list missing C, it is rejected
        missing_item_resp = client.put(
            f"/watchlists/{wl_id}/order",
            json={"expected_version": 4, "item_ids": [item_b["id"], item_a["id"]]},
        )
        assert missing_item_resp.status_code == 409

        current = client.get(f"/watchlists/{wl_id}").json()
        assert [i["id"] for i in current["items"]] == [item_a["id"], item_b["id"], item_c["id"]]


def test_e1_reorder_after_concurrent_delete_returns_409_and_never_resurrects_deleted_item(
    tmp_path: Path,
) -> None:
    with make_client(tmp_path) as (client, _, router):
        _mock_basic_assets(router)
        wl_id = client.post("/watchlists", json={"name": "Shared"}).json()["id"]

        item_a = client.post(
            f"/watchlists/{wl_id}/items",
            json={"asset_type": "stock", "provider_id": "AAPL"},
        ).json()
        item_b = client.post(
            f"/watchlists/{wl_id}/items",
            json={"asset_type": "stock", "provider_id": "MSFT"},
        ).json()
        item_c = client.post(
            f"/watchlists/{wl_id}/items",
            json={"asset_type": "stock", "provider_id": "NVDA"},
        ).json()
        assert item_c["watchlist_version"] == 4

        # Phone B deletes item C (version becomes 5)
        del_resp = client.delete(f"/watchlists/{wl_id}/items/{item_c['id']}")
        assert del_resp.status_code == 204

        # Phone A submits stale reorder that still includes deleted item C
        stale_v4 = client.put(
            f"/watchlists/{wl_id}/order",
            json={"expected_version": 4, "item_ids": [item_c["id"], item_b["id"], item_a["id"]]},
        )
        assert stale_v4.status_code == 409

        stale_v5 = client.put(
            f"/watchlists/{wl_id}/order",
            json={"expected_version": 5, "item_ids": [item_c["id"], item_b["id"], item_a["id"]]},
        )
        assert stale_v5.status_code == 409

        current = client.get(f"/watchlists/{wl_id}").json()
        assert [i["id"] for i in current["items"]] == [item_a["id"], item_b["id"]]


def test_e1_reorder_rejects_duplicate_ids_and_persists_valid_reorder(
    tmp_path: Path,
) -> None:
    with make_client(tmp_path) as (client, _, router):
        _mock_basic_assets(router)
        wl_id = client.post("/watchlists", json={"name": "Custom"}).json()["id"]

        item_a = client.post(
            f"/watchlists/{wl_id}/items",
            json={"asset_type": "stock", "provider_id": "AAPL"},
        ).json()
        item_b = client.post(
            f"/watchlists/{wl_id}/items",
            json={"asset_type": "stock", "provider_id": "MSFT"},
        ).json()

        dup_resp = client.put(
            f"/watchlists/{wl_id}/order",
            json={"expected_version": 3, "item_ids": [item_a["id"], item_a["id"]]},
        )
        assert dup_resp.status_code == 400

        ok_resp = client.put(
            f"/watchlists/{wl_id}/order",
            json={"expected_version": 3, "item_ids": [item_b["id"], item_a["id"]]},
        )
        assert ok_resp.status_code == 200
        assert ok_resp.json() == {
            "watchlist_id": wl_id,
            "version": 4,
            "item_ids": [item_b["id"], item_a["id"]],
        }

        current = client.get(f"/watchlists/{wl_id}").json()
        assert current["version"] == 4
        assert [(i["id"], i["position"]) for i in current["items"]] == [
            (item_b["id"], 0),
            (item_a["id"], 1),
        ]


def test_e1_concurrent_reorders_serialize_cleanly_to_200_and_409(
    tmp_path: Path,
) -> None:
    with make_client(tmp_path) as (client, _, router):
        _mock_basic_assets(router)
        wl_id = client.post("/watchlists", json={"name": "Race"}).json()["id"]
        item_a = client.post(
            f"/watchlists/{wl_id}/items",
            json={"asset_type": "stock", "provider_id": "AAPL"},
        ).json()
        item_b = client.post(
            f"/watchlists/{wl_id}/items",
            json={"asset_type": "stock", "provider_id": "MSFT"},
        ).json()
        item_c = client.post(
            f"/watchlists/{wl_id}/items",
            json={"asset_type": "stock", "provider_id": "NVDA"},
        ).json()

        def submit_reorder(order: list[str]) -> int:
            resp = client.put(
                f"/watchlists/{wl_id}/order",
                json={"expected_version": 4, "item_ids": order},
            )
            return resp.status_code

        orders = [
            [item_c["id"], item_b["id"], item_a["id"]],
            [item_b["id"], item_a["id"], item_c["id"]],
        ]
        with ThreadPoolExecutor(max_workers=2) as pool:
            statuses = list(pool.map(submit_reorder, orders))

        assert sorted(statuses) == [200, 409]
        current = client.get(f"/watchlists/{wl_id}").json()
        assert current["version"] == 5
        assert {i["id"] for i in current["items"]} == {item_a["id"], item_b["id"], item_c["id"]}
