from capex.eia_parse import _map_status, status_code_of


def test_status_reads_both_workbook_styles():
    assert status_code_of("(U) Under construction") == "U"
    assert _map_status("(V) Under construction, more than 50 percent complete", "Planned") == (
        "construction"
    )
    assert _map_status("U", "Planned") == "construction"
    assert _map_status("(P) Planned for installation", "Planned") == "planned"
