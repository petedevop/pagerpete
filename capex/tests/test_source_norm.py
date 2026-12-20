from capex.source_norm import normalize_site_sources, primary_source_url


def test_dedupes_and_drops_fragment_stubs():
    src = normalize_site_sources(
        [
            "epoch",
            "https://gis.maricopa.gov/aqd/recordsviewer/#",
            "https://gis.maricopa.gov/aqd/recordsviewer/",
            "epoch",
        ]
    )
    assert src[0] == "epoch"
    assert "gis.maricopa.gov" in src[1]
    assert len(src) == 2


def test_primary_prefers_https_over_epoch_token():
    src = ["epoch", "https://www.census.gov/construction/c30/xlsx/privsatime.xlsx"]
    assert primary_source_url(src).startswith("https://www.census.gov")