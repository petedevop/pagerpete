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

def test_social_posts_are_not_sources():
    src = normalize_site_sources(
        [
            "epoch",
            "https://www.linkedin.com/posts/x",
            "https://web.archive.org/web/2026/https://www.linkedin.com/posts/x",
            "https://x.com/a/status/1",
            "https://netflix.com/a",
        ]
    )
    assert src == ["epoch", "https://netflix.com/a"]
