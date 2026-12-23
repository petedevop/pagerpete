from capex.fetch.robots import Robots

AGENT = "capex-source-check/1.0"


def test_the_longest_rule_wins():
    rules = Robots("User-agent: *\nDisallow: /*/\nAllow: /taxes/\nDisallow: /taxes/secret/", AGENT)
    assert rules.allows("https://a.test/taxes/list.php")
    assert not rules.allows("https://a.test/other/list.php")
    assert not rules.allows("https://a.test/taxes/secret/x")
    assert rules.allows("https://a.test/top.html")


def test_wildcards_and_line_ends():
    rules = Robots("User-agent: *\nDisallow: /*.csv$\nDisallow: /private", AGENT)
    assert not rules.allows("https://a.test/data/x.csv")
    assert rules.allows("https://a.test/data/x.csv.html")
    assert not rules.allows("https://a.test/private/x")


def test_disallow_everything_and_nothing():
    assert not Robots("User-agent: *\nDisallow: /", AGENT).allows("https://a.test/x")
    assert not Robots("User-agent: *\nDisallow: *", AGENT).allows("https://a.test/x")
    assert Robots("User-agent: *\nDisallow:", AGENT).allows("https://a.test/x")
    assert Robots("", AGENT).allows("https://a.test/x")


def test_a_group_for_this_crawler_beats_the_general_one():
    text = "User-agent: *\nDisallow: /\n\nUser-agent: capex-source-check\nCrawl-delay: 9\nAllow: /"
    rules = Robots(text, AGENT)
    assert rules.allows("https://a.test/x")
    assert rules.delay == 9
