"""Modelled systematic-desk CapEx overlay on the campus map.

Every dollar figure is either a public list price (cited) or a labelled
assumption. Nothing here is a live fund book or a performance claim.
"""

from __future__ import annotations

from typing import Any

HOURS_PER_MONTH = 730
P5_ONDEMAND_USD_H = 55.04
P5_CSP_1Y_USD_H = 43.344
P5_CSP_3Y_USD_H = 40.42138
RESERVED_INSTANCES = 4
GPUS_PER_INSTANCE = 8
TARGET_UTIL = 0.70
BURST_FRAC = 0.08
CABINETS = 2
CABINET_SPACE_USD = 1329.95
CABINET_KVA = 4.99
POWER_USD_PER_KVA = 272.05
FIBER_XC_USD = 282.12
FIBER_XC_COUNT = 4
CME_ECONNECT_10G_USD = 6000.0
CTA_DIRECT_ACCESS_USD = 1250.0 + 1750.0 + 750.0 + 1250.0
CTA_NONDISPLAY_CAT1_USD = 2000.0 + 2000.0 + 1000.0 + 1000.0
DATABENTO_PLUS_USD = 1750.0
NASDAQ_MBO_USD_PER_GB = 1.20
NASDAQ_MBP10_USD_PER_GB = 0.40
S3_STANDARD_USD_PER_GB = 0.023
L3_REPLAY_TB = 18.0
MODELLED_MESSAGES = 12_000_000_000
CTA_PRO_DEVICES = 24
CTA_A_DEVICE_USD = 27.0
CTA_B_DEVICE_USD = 23.0

PODS: list[dict[str, Any]] = [
    {
        "id": "eq_statarb",
        "name": "Equity Stat Arb",
        "gpu_share": 0.22,
        "msg_share": 0.20,
        "book": "L3",
        "illustrative_sharpe": 1.6,
    },
    {
        "id": "fut_cta",
        "name": "Futures CTA",
        "gpu_share": 0.10,
        "msg_share": 0.16,
        "book": "L2",
        "illustrative_sharpe": 0.9,
    },
    {
        "id": "opt_mm",
        "name": "Options Market Making",
        "gpu_share": 0.08,
        "msg_share": 0.22,
        "book": "L3",
        "illustrative_sharpe": 1.8,
    },
    {
        "id": "eq_ls",
        "name": "Equity Long/Short",
        "gpu_share": 0.12,
        "msg_share": 0.10,
        "book": "L2",
        "illustrative_sharpe": 1.1,
    },
    {
        "id": "fx",
        "name": "FX",
        "gpu_share": 0.08,
        "msg_share": 0.10,
        "book": "L1",
        "illustrative_sharpe": 0.8,
    },
    {
        "id": "credit",
        "name": "Credit",
        "gpu_share": 0.08,
        "msg_share": 0.06,
        "book": "L1",
        "illustrative_sharpe": 0.7,
    },
    {
        "id": "cmdty",
        "name": "Commodities",
        "gpu_share": 0.10,
        "msg_share": 0.10,
        "book": "L2",
        "illustrative_sharpe": 1.0,
    },
    {
        "id": "ml_overlay",
        "name": "ML Overlay",
        "gpu_share": 0.22,
        "msg_share": 0.06,
        "book": "L2",
        "illustrative_sharpe": 1.3,
    },
]


def _round(n: float, digits: int = 2) -> float:
    return round(float(n), digits)


def _it_mw(site: dict, key: str) -> float:
    if site.get("mw_basis") == "facility":
        return 0.0
    v = site.get(key)
    return float(v) if v else 0.0


def _supply(payload: dict) -> dict[str, Any]:
    sites = payload.get("sites") or []
    planned = sum(_it_mw(s, "mw_planned") for s in sites)
    operating = sum(_it_mw(s, "mw_operating") for s in sites)
    troubled = [
        s
        for s in sites
        if any(
            (fl.get("kind") in ("pause", "force_majeure", "delay", "cancel"))
            for fl in (s.get("flags") or [])
        )
        or s.get("status") in ("paused", "cancelled")
    ]
    ratios = []
    for s in sites:
        if s.get("mw_basis") == "facility":
            continue
        capex = s.get("capex_usd_bn")
        mw = s.get("mw_operating")
        if capex and mw:
            ratios.append((float(capex) * 1000.0) / float(mw))
    ratios.sort()
    median = ratios[len(ratios) // 2] if ratios else None
    return {
        "campus_count": len(sites),
        "it_mw_planned": int(round(planned)),
        "it_mw_operating": int(round(operating)),
        "operating_share": _round(operating / planned, 4) if planned else None,
        "troubled_sites": len(troubled),
        "median_usd_m_per_it_mw": _round(median, 1) if median is not None else None,
        "research_kw_modelled": _round(RESERVED_INSTANCES * GPUS_PER_INSTANCE * 0.7, 1),
    }


def build_quant_estate(payload: dict) -> dict[str, Any]:
    gpu_share = sum(p["gpu_share"] for p in PODS)
    msg_share = sum(p["msg_share"] for p in PODS)
    if abs(gpu_share - 1.0) > 1e-9 or abs(msg_share - 1.0) > 1e-9:
        raise ValueError("pod shares must sum to 1")

    reserved_hours = RESERVED_INSTANCES * HOURS_PER_MONTH
    utilised_hours = reserved_hours * TARGET_UTIL
    burst_hours = reserved_hours * BURST_FRAC
    reserved_usd = RESERVED_INSTANCES * P5_CSP_1Y_USD_H * HOURS_PER_MONTH
    burst_usd = burst_hours * P5_ONDEMAND_USD_H
    ondemand_same_hours_usd = (utilised_hours + burst_hours) * P5_ONDEMAND_USD_H
    research_compute_usd = reserved_usd + burst_usd
    billed_hours = utilised_hours + burst_hours
    cost_per_instance_hour = research_compute_usd / billed_hours
    cost_per_gpu_hour = cost_per_instance_hour / GPUS_PER_INSTANCE

    cabinet_usd = CABINETS * (CABINET_SPACE_USD + CABINET_KVA * POWER_USD_PER_KVA)
    xc_usd = FIBER_XC_COUNT * FIBER_XC_USD
    colo_usd = cabinet_usd + xc_usd + CME_ECONNECT_10G_USD
    sip_usd = (
        CTA_DIRECT_ACCESS_USD
        + CTA_NONDISPLAY_CAT1_USD
        + CTA_PRO_DEVICES * (CTA_A_DEVICE_USD + CTA_B_DEVICE_USD)
    )
    l3_gb = L3_REPLAY_TB * 1024.0
    l3_storage_usd = l3_gb * S3_STANDARD_USD_PER_GB
    l3_pull_usd = l3_gb * NASDAQ_MBO_USD_PER_GB
    research_data_usd = DATABENTO_PLUS_USD + l3_storage_usd
    production_usd = colo_usd + sip_usd
    total_usd = research_compute_usd + research_data_usd + production_usd
    usd_per_million_msgs = production_usd / (MODELLED_MESSAGES / 1_000_000.0)

    be_1y = P5_CSP_1Y_USD_H / P5_ONDEMAND_USD_H
    be_3y = P5_CSP_3Y_USD_H / P5_ONDEMAND_USD_H
    wait_70 = TARGET_UTIL / (1.0 - TARGET_UTIL)
    wait_85 = 0.85 / (1.0 - 0.85)

    pods_out = []
    charge_sum = 0.0
    for pod in PODS:
        research_usd = (research_compute_usd + research_data_usd) * pod["gpu_share"]
        prod_usd = production_usd * pod["msg_share"]
        pod_total = research_usd + prod_usd
        charge_sum += pod_total
        sharpe_per_10k = pod["illustrative_sharpe"] / (pod_total / 10_000.0)
        pods_out.append(
            {
                "id": pod["id"],
                "name": pod["name"],
                "book": pod["book"],
                "gpu_share": pod["gpu_share"],
                "msg_share": pod["msg_share"],
                "illustrative_sharpe": pod["illustrative_sharpe"],
                "research_usd": _round(research_usd),
                "production_usd": _round(prod_usd),
                "chargeback_usd": _round(pod_total),
                "sharpe_per_10k_usd": _round(sharpe_per_10k, 3),
            }
        )

    rounded_total = _round(total_usd)
    drift = _round(rounded_total - sum(p["chargeback_usd"] for p in pods_out))
    if pods_out and drift:
        pods_out[-1]["chargeback_usd"] = _round(pods_out[-1]["chargeback_usd"] + drift)
        charge_sum = rounded_total

    return {
        "label": "modelled",
        "as_of": payload.get("as_of"),
        "note": (
            "Illustrative eight-pod systematic desk. Public list prices cited; "
            "pod shares, utilisation, message count and Sharpe figures are assumptions."
        ),
        "benchmarks": [
            {
                "id": "aws_p5_ondemand",
                "item": "AWS p5.48xlarge on-demand, Linux, us-east-1",
                "usd": P5_ONDEMAND_USD_H,
                "unit": "USD/hour",
                "url": "https://aws.amazon.com/ec2/pricing/on-demand/",
                "read": "2026-12-19",
            },
            {
                "id": "aws_p5_csp_1y",
                "item": "AWS Compute Savings Plan, 1 year, no upfront, p5.48xlarge",
                "usd": P5_CSP_1Y_USD_H,
                "unit": "USD/hour",
                "url": "https://aws.amazon.com/savingsplans/compute-pricing/",
                "read": "2026-12-18",
            },
            {
                "id": "aws_p5_csp_3y",
                "item": "AWS Compute Savings Plan, 3 year, no upfront, p5.48xlarge",
                "usd": _round(P5_CSP_3Y_USD_H, 5),
                "unit": "USD/hour",
                "url": "https://aws.amazon.com/savingsplans/compute-pricing/",
                "read": "2026-12-18",
            },
            {
                "id": "eqx_ny4_cabinet",
                "item": "Equinix NY4 secure cabinet up to 4.99 kVA (GSA GS-35F-401BA)",
                "usd": CABINET_SPACE_USD,
                "unit": "USD/month",
                "url": "https://www.gsaelibrary.gsa.gov/",
                "read": "2025-11-07",
            },
            {
                "id": "cme_econnect_10g",
                "item": "CME EConnect Secaucus 10 Gbps",
                "usd": CME_ECONNECT_10G_USD,
                "unit": "USD/month",
                "url": "https://www.cmegroup.com/solutions/market-access/globex/connectivity-options.html",
                "read": "2026-12-20",
            },
            {
                "id": "cta_sip",
                "item": "CTA Network A+B direct access plus Category 1 non-display",
                "usd": CTA_DIRECT_ACCESS_USD + CTA_NONDISPLAY_CAT1_USD,
                "unit": "USD/month",
                "url": "https://www.ctaplan.com/publicdocs/ctaplan/Schedule_of_Market_Data_Charges.pdf",
                "read": "2026-12-20",
            },
            {
                "id": "databento_plus",
                "item": "Databento Plus licence (CME coverage on the public plan card)",
                "usd": DATABENTO_PLUS_USD,
                "unit": "USD/month",
                "url": "https://databento.com/pricing",
                "read": "2026-12-20",
            },
            {
                "id": "s3_standard",
                "item": "Amazon S3 Standard, first 50 TB, us-east-1",
                "usd": S3_STANDARD_USD_PER_GB,
                "unit": "USD/GB-month",
                "url": "https://aws.amazon.com/s3/pricing/",
                "read": "2026-12-14",
            },
        ],
        "assumptions": {
            "pods": 8,
            "reserved_p5_instances": RESERVED_INSTANCES,
            "h100_count": RESERVED_INSTANCES * GPUS_PER_INSTANCE,
            "hours_per_month": HOURS_PER_MONTH,
            "target_utilisation": TARGET_UTIL,
            "burst_fraction": BURST_FRAC,
            "cabinets_ny4": CABINETS,
            "modelled_messages_per_month": MODELLED_MESSAGES,
            "l3_replay_tb": L3_REPLAY_TB,
            "nasdaq_mbo_usd_per_gb": NASDAQ_MBO_USD_PER_GB,
            "nasdaq_mbp10_usd_per_gb": NASDAQ_MBP10_USD_PER_GB,
        },
        "supply": _supply(payload),
        "research": {
            "reserved_usd": _round(reserved_usd),
            "burst_usd": _round(burst_usd),
            "compute_usd": _round(research_compute_usd),
            "data_usd": _round(research_data_usd),
            "utilised_instance_hours": _round(utilised_hours, 1),
            "burst_instance_hours": _round(burst_hours, 1),
            "cost_per_backtest_hour_usd": _round(cost_per_instance_hour),
            "cost_per_gpu_hour_usd": _round(cost_per_gpu_hour),
            "ondemand_same_hours_usd": _round(ondemand_same_hours_usd),
            "l3_storage_usd": _round(l3_storage_usd),
            "l3_pull_usd_once": _round(l3_pull_usd),
        },
        "production": {
            "cabinet_usd": _round(cabinet_usd),
            "cross_connect_usd": _round(xc_usd),
            "cme_econnect_usd": CME_ECONNECT_10G_USD,
            "colo_usd": _round(colo_usd),
            "sip_usd": _round(sip_usd),
            "total_usd": _round(production_usd),
            "usd_per_million_messages": _round(usd_per_million_msgs, 4),
        },
        "reservation": {
            "csp_1y_breakeven_util": _round(be_1y, 4),
            "csp_3y_breakeven_util": _round(be_3y, 4),
            "queue_wait_factor_70": _round(wait_70, 2),
            "queue_wait_factor_85": _round(wait_85, 2),
            "csp_1y_wins_at_target_util": TARGET_UTIL >= be_1y,
        },
        "totals": {
            "monthly_usd": _round(total_usd),
            "chargeback_usd": _round(charge_sum),
        },
        "pods": pods_out,
        "storage_tiers": [
            {
                "tier": "L1",
                "schema": "MBP-1 / SIP top of book",
                "use": "Production risk and research screens",
                "usd_month": _round(sip_usd),
            },
            {
                "tier": "L2",
                "schema": "MBP-10 depth",
                "use": "Replay and queue-position research",
                "usd_month": _round(DATABENTO_PLUS_USD),
            },
            {
                "tier": "L3",
                "schema": "MBO order-by-order",
                "use": "Tick replay on object storage",
                "usd_month": _round(l3_storage_usd),
            },
        ],
    }


def assert_quant_estate(estate: dict) -> None:
    pods = estate.get("pods") or []
    if len(pods) != 8:
        raise ValueError("quant_estate must have 8 pods")
    gpu = sum(float(p["gpu_share"]) for p in pods)
    msg = sum(float(p["msg_share"]) for p in pods)
    if abs(gpu - 1.0) > 1e-9 or abs(msg - 1.0) > 1e-9:
        raise ValueError("quant_estate pod shares must sum to 1")
    charged = sum(float(p["chargeback_usd"]) for p in pods)
    total = float(estate["totals"]["monthly_usd"])
    if abs(charged - total) > 0.05:
        raise ValueError(f"chargeback {charged} != monthly {total}")
    if estate.get("label") != "modelled":
        raise ValueError("quant_estate must be labelled modelled")
