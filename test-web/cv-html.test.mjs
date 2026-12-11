import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	cvIndexHtml,
	cvPageHtml,
	educationItemHtml,
	roleItemHtml,
} from "../scripts/lib/cv-render.mjs";

const CONTACTS = {
	email: "pete@pagerpete.com",
	telegram: "https://t.me/pagerpete",
	linkedin: "https://www.linkedin.com/in/peter-gilham/",
	github: "https://github.com/petedevop",
};

const BUILDS =
	"Builds full-stack apps end to end: front end, back end and data pipelines. This site and its live Ethereum RPC board were designed, built and run solo.";

/** @param {Partial<import('../scripts/lib/cv-render.mjs').CvData>} [over]
 * @returns {import('../scripts/lib/cv-render.mjs').CvData}
 */
function sampleCv(over = {}) {
	return {
		name: "Test",
		headline: "SRE / DevOps / Builder · 20-year career · available to work",
		location: "Mexico",
		contacts: CONTACTS,
		roles: [
			{
				employer: "Paradigm",
				title: "SRE",
				display_heading: "SRE · Paradigm",
				shelf_label: "PARADIGM",
				start: "Jun 2024",
				end: "Present",
				highlights: ["a"],
			},
			{
				employer: "Sky Group",
				title: "Dev",
				shelf_label: "SKY",
				start: "2008",
				end: "2011",
				highlights: ["b"],
			},
		],
		skills: {
			technology_groups: [{ label: "Testing", items: ["K8s"] }],
			builds: BUILDS,
		},
		education: [
			{
				institution: "University of Nottingham",
				degree: "MSc Physics",
				grade: "1st (Hons)",
				start: "Sep 2001",
				end: "Oct 2005",
			},
		],
		pdf: "/cv/x.pdf",
		...over,
	};
}

describe("cv-render.mjs", () => {
	it("escapes XSS in role summary", () => {
		const html = roleItemHtml(
			{
				employer: "<img onerror=1>",
				title: "SRE",
				start: "2024",
				end: "Present",
				highlights: ["ok"],
			},
			true,
		);
		assert.match(html, /&lt;img/i);
		assert.doesNotMatch(html, /<img onerror/i);
	});

	it("cvIndexHtml shows labels, years, jump links, escaping", () => {
		const html = cvIndexHtml([
			{
				employer: "Paradigm",
				title: "SRE",
				shelf_label: "PARADIGM",
				start: "Jun 2024",
				end: "Oct 2026",
				highlights: [],
			},
			{
				employer: "<script>alert(1)</script>",
				title: "Dev",
				shelf_label: "ALGORAND",
				start: "Sep 2022",
				end: "Jun 2024",
				highlights: [],
			},
		]);
		assert.match(html, /class="row-list cv-index"/);
		assert.match(html, /PARADIGM/);
		assert.match(html, /2024/);
		assert.match(html, /href="#cv-role-0"/);
		assert.match(html, /href="#cv-role-1"/);
		assert.match(html, /ALGORAND/);
		assert.match(html, /2022/);
		assert.doesNotMatch(html, /<script/i);
		assert.doesNotMatch(html, /style=/);
	});

	it("roleItemHtml uses employer heading and start year in summary", () => {
		const html = roleItemHtml(sampleCv().roles[0], false, 0);
		assert.match(html, /class="cv-employer-heading">PARADIGM</);
		assert.match(html, /class="cv-role-year meta">2024</);
		assert.match(html, /class="cv-role-title">SRE</);
		assert.doesNotMatch(html, /cv-role-details" open/);
	});

	it("roleItemHtml links company sites (https only) in a new tab", () => {
		const role = {
			...sampleCv().roles[0],
			links: [
				{ label: "paradigm.xyz", url: "https://www.paradigm.xyz/about" },
				{ label: "bad", url: "javascript:alert(1)" },
			],
		};
		const html = roleItemHtml(role, false, 0);
		assert.match(
			html,
			/<a href="https:\/\/www\.paradigm\.xyz\/about" target="_blank" rel="noopener noreferrer">paradigm\.xyz/,
		);
		assert.doesNotMatch(html, /javascript:/);
		assert.doesNotMatch(
			roleItemHtml(sampleCv().roles[0], false, 0),
			/cv-role-links/,
		);
	});

	it("roleItemHtml renders technology chips via shared docs map", () => {
		const html = roleItemHtml(
			{
				...sampleCv().roles[0],
				technologies: [
					"Linux",
					"Oracle",
					"Jenkins",
					"Ansible",
					"ETL",
					"SC Clearance",
				],
			},
			false,
			0,
		);
		assert.match(html, /class="cv-skill-chips cv-role-tech"/);
		assert.match(html, /<span class="cv-skill-chip">Linux<\/span>/);
		assert.match(html, /<span class="cv-skill-chip">Oracle<\/span>/);
		assert.match(html, /<span class="cv-skill-chip">Jenkins<\/span>/);
		assert.match(html, /<span class="cv-skill-chip">Ansible<\/span>/);
		assert.match(html, /<span class="cv-skill-chip">ETL<\/span>/);
		assert.match(html, /<span class="cv-skill-chip">SC Clearance<\/span>/);
		assert.doesNotMatch(html, /<a class="cv-skill-chip"/);
	});

	it("cvPageHtml has summary then role timeline (no cv-index, no headline)", () => {
		const html = cvPageHtml(
			sampleCv({
				summary:
					"Freelance DevOps engineer. Servers, deployments, databases and networking.",
			}),
		);
		const summary = html.indexOf("cv-summary");
		const timeline = html.indexOf("cv-timeline");
		assert.ok(summary >= 0 && timeline > summary);
		assert.doesNotMatch(html, /cv-headline/);
		assert.doesNotMatch(html, /exp-title/);
		assert.doesNotMatch(html, />EXPERIENCE</);
	});

	it("cvPageHtml has no contacts line", () => {
		const html = cvPageHtml(sampleCv());
		assert.doesNotMatch(html, /cv-contacts/);
		assert.doesNotMatch(html, />Email</);
		assert.doesNotMatch(html, />Telegram</);
	});

	it("skill chips are plain text, not outbound links", () => {
		const html = cvPageHtml({
			...sampleCv(),
			skills: {
				technology_groups: [{ label: "Cloud", items: ["AWS", "UnknownTool"] }],
				builds: "",
			},
		});
		assert.match(html, /<span class="cv-skill-chip">AWS<\/span>/);
		assert.match(html, /<span class="cv-skill-chip">UnknownTool<\/span>/);
		assert.doesNotMatch(html, /<a class="cv-skill-chip"/);
	});

	it("cvPageHtml omits Builds copy when empty", () => {
		const html = cvPageHtml({
			...sampleCv(),
			skills: { ...sampleCv().skills, builds: "" },
		});
		assert.doesNotMatch(html, /cv-builds-copy/);
		assert.doesNotMatch(html, /full-stack apps end to end/);
	});

	it("cvPageHtml renders Builds copy", () => {
		const html = cvPageHtml(sampleCv());
		assert.match(html, /full-stack apps end to end/);
		assert.doesNotMatch(html, /passionate/i);
	});

	it("educationItemHtml uses exact degree string and escapes", () => {
		const html = educationItemHtml({
			institution: "<b>x</b>",
			degree: "MSc Physics",
			grade: "1st (Hons)",
			start: "2001",
			end: "Oct 2005",
		});
		assert.match(html, /MSc Physics · 1st \(Hons\)/);
		assert.match(html, /cv-edu-meta/);
		assert.match(html, /&lt;b&gt;x&lt;\/b&gt; · 2005/);
		assert.doesNotMatch(html, /<img/);
	});

	it("cvPageHtml renders an escaped summary only when present", () => {
		assert.doesNotMatch(cvPageHtml(sampleCv()), /cv-summary/);
		const html = cvPageHtml(sampleCv({ summary: "Runs <prod> & on-call" }));
		assert.match(
			html,
			/<p class="cv-summary">Runs &lt;prod&gt; &amp; on-call<\/p>/,
		);
	});

	it("cvPageHtml renders folded skill group tiles", () => {
		const html = cvPageHtml(sampleCv());
		assert.match(html, /class="cv-skill-tile"/);
		assert.match(html, /class="cv-skill-tile-summary"/);
		assert.match(html, /class="cv-skill-tile-count meta"/);
		assert.doesNotMatch(html, /cv-skill-tile" open/);
		assert.doesNotMatch(html, /cv-skills-grid/);
	});

	/** @param {string[]} ends */
	function pageWithEnds(ends) {
		return cvPageHtml({
			...sampleCv(),
			roles: ends.map((end, i) => ({
				employer: `Employer ${i}`,
				title: "SRE",
				start: "2008",
				end,
				highlights: [`h${i}`],
			})),
		});
	}

	/** @param {string} html */
	function openRoleIndexes(html) {
		return html
			.split(/<details class="cv-role-details"/)
			.slice(1)
			.flatMap((chunk, i) => (/^ open/.test(chunk) ? [i] : []));
	}

	it("cvPageHtml has visible section headings and role ids", () => {
		const html = cvPageHtml(sampleCv());
		assert.match(
			html,
			/<h3 id="skills-title"[^>]*class="[^"]*cv-block-title[^"]*">Skills<\/h3>/,
		);
		assert.match(
			html,
			/<h3 id="edu-title"[^>]*class="[^"]*cv-block-title[^"]*">Education<\/h3>/,
		);
		assert.match(html, /id="cv-role-0"/);
		assert.doesNotMatch(html, /Roles sought/i);
		assert.match(html, /cv-skills-tiles/);
		assert.match(html, />Testing</);
	});

	it("roleItemHtml shows full employer names from cv.json labels", () => {
		const rbs = roleItemHtml(
			{
				employer: "Royal Bank of Scotland",
				title: "Dev Infrastructure Engineer",
				shelf_label: "Royal Bank of Scotland",
				start: "Jan 2018",
				end: "Jan 2020",
				highlights: ["x"],
			},
			false,
			3,
		);
		assert.match(rbs, /ROYAL BANK OF SCOTLAND/);
		const barclays = roleItemHtml(
			{
				employer: "Barclays Capital",
				title: "Data Engineer",
				shelf_label: "Barclays Capital",
				start: "Jun 2011",
				end: "Dec 2014",
				highlights: ["y"],
			},
			false,
			4,
		);
		assert.match(barclays, /BARCLAYS CAPITAL/);
	});

	it("roles stay collapsed by default regardless of end date", () => {
		for (const html of [
			pageWithEnds(["Oct 2026", "Jun 2024", "Sep 2022"]),
			pageWithEnds(["Oct 2026", "Present", "Sep 2022"]),
		]) {
			assert.deepEqual(openRoleIndexes(html), []);
			assert.equal(html.match(/cv-role-details" open/g)?.length ?? 0, 0);
		}
	});
});
