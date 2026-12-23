from __future__ import annotations

SCOPES = frozenset({"powered_shell", "turnkey_facility", "full_stack_it"})


def infer_capex_scope(site: dict) -> str:
    explicit = site.get("capex_scope")
    if explicit in SCOPES:
        return explicit

    capex = site.get("capex_usd_bn")
    mw = site.get("mw_operating")
    basis = site.get("mw_basis")
    dpm_m: float | None = None
    if capex and mw and basis != "facility":
        dpm_m = (float(capex) * 1000.0) / float(mw)

    tenants = site.get("tenants") or []
    op_l = (site.get("operator") or "").lower()
    ai_ops = ("openai", "anthropic", "meta", "google", "microsoft")
    heavy_ai = any(
        t.lower() in {"openai", "anthropic", "meta", "google", "spacexai", "xai"}
        for t in tenants
    ) or any(k in op_l for k in ai_ops)

    if dpm_m is not None and dpm_m >= 35 and heavy_ai:
        return "full_stack_it"
    if basis == "facility" and (dpm_m is None or dpm_m < 25):
        return "powered_shell"
    if dpm_m is not None and dpm_m >= 8:
        return "turnkey_facility"
    if "lease" in (site.get("financing") or []):
        return "powered_shell"
    if basis == "facility":
        return "turnkey_facility"
    if heavy_ai and dpm_m and dpm_m >= 20:
        return "full_stack_it"
    return "turnkey_facility"