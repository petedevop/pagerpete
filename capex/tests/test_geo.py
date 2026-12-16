from capex.geo import haversine_km, in_us


def test_haversine_zero():
    assert haversine_km(40.0, -90.0, 40.0, -90.0) == 0.0


def test_in_us_conus():
    assert in_us(39.0, -98.0)
    assert not in_us(51.5, 0.1)