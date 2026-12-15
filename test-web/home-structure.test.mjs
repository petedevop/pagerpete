import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

/** @param {string} dir */
function publicHtmlFiles(dir) {
	/** @type {string[]} */
	const out = [];
	for (const ent of readdirSync(dir, { withFileTypes: true })) {
		const p = path.join(dir, ent.name);
		if (ent.isDirectory()) out.push(...publicHtmlFiles(p));
		else if (ent.name.endsWith(".html")) out.push(p);
	}
	return out;
}
const indexHtml = readFileSync(
	path.join(ROOT, "public/sre/index.html"),
	"utf8",
);

function heroSectionChunk(html) {
	const heroStart = html.indexOf('<section class="scene scene-hero"');
	const heroEnd = html.indexOf('<section id="services"');
	assert.ok(heroStart > -1 && heroEnd > heroStart);
	return html.slice(heroStart, heroEnd);
}
const _raceViewJs = readFileSync(
	path.join(ROOT, "public/js/race-view.js"),
	"utf8",
);
const homeCss = readFileSync(path.join(ROOT, "public/css/home.css"), "utf8");
const siteCss = readFileSync(path.join(ROOT, "public/css/site.css"), "utf8");

describe("home structure", () => {
	it("site header has accessible name and no text logo link", () => {
		assert.match(
			indexHtml,
			/<header class="site-header" aria-label="Pager Pete">/,
		);
		const headerEnd = indexHtml.indexOf(
			"</header>",
			indexHtml.indexOf("site-header"),
		);
		const header = indexHtml.slice(
			indexHtml.indexOf('<header class="site-header"'),
			headerEnd,
		);
		assert.match(header, /class="site-brand"/);
		assert.match(header, /nav aria-label="Primary"/);
	});

	it("section order is hero, services, cv, faq, board", () => {
		const hero = indexHtml.indexOf('id="screen-hero"');
		const services = indexHtml.indexOf('id="services"');
		const faq = indexHtml.indexOf('id="faq"');
		const cv = indexHtml.indexOf('id="cv"');
		const board = indexHtml.indexOf('id="board"');
		assert.ok(
			hero >= 0 && services > hero && cv > services && faq > cv && board > faq,
		);
	});

	it("home title starts with Pager Pete and FAQ mirrored in FAQPage JSON-LD", () => {
		assert.match(
			indexHtml,
			/<title>Peter Gilham: Senior DevOps Engineer, 24\/7 On-call \| Pager Pete<\/title>/,
		);
		const ld = JSON.parse(
			indexHtml.match(
				/<script type="application\/ld\+json">([\s\S]*?)<\/script>/,
			)[1],
		);
		const person = ld["@graph"].find((n) => n["@type"] === "Person");
		assert.equal(person.jobTitle, "DevOps Engineer");
		const svc = ld["@graph"].find((n) => n["@type"] === "ProfessionalService");
		assert.equal(svc.makesOffer, undefined);
		const faqLd = ld["@graph"].find((n) => n["@type"] === "FAQPage");
		const qs = [
			...indexHtml.matchAll(/<summary class="faq-q">([^<]+)<\/summary>/g),
		].map((m) => m[1]);
		assert.ok(qs.length >= 4);
		assert.deepEqual(
			faqLd.mainEntity.map((q) => q.name),
			qs,
		);
	});

	it("Page Pete form has message, contact, and send — no service picker", () => {
		const pageStart = indexHtml.indexOf('<section id="page"');
		const pageEnd = indexHtml.indexOf("</section>", pageStart);
		const pageChunk = indexHtml.slice(pageStart, pageEnd);
		assert.match(pageChunk, /id="compose-need"[^>]*rows="5"/);
		assert.match(pageChunk, /id="compose-contact"/);
		assert.match(pageChunk, /id="compose-send"/);
	});

	it("services section is the track record only (no offer cards or how-it-works)", () => {
		const start = indexHtml.indexOf('<section id="services"');
		const chunk = indexHtml.slice(
			start,
			indexHtml.indexOf("</section>", start),
		);
		assert.doesNotMatch(chunk, /class="service-card"/);
		assert.doesNotMatch(chunk, /What I cover/);
		assert.doesNotMatch(
			chunk,
			/class="step|class="offer-|Three ways|How it works/,
		);
		assert.equal((chunk.match(/class="proof-item"/g) || []).length, 3);
		assert.doesNotMatch(chunk, /id="oncall"/);
		assert.match(
			chunk,
			/id="services-title" class="services-subtitle">Track record</,
		);
	});

	it("exactly one compose-form inside #page", () => {
		assert.equal((indexHtml.match(/id="compose-form"/g) || []).length, 1);
		const pageStart = indexHtml.indexOf('<section id="page"');
		const pageEnd = indexHtml.indexOf("</section>", pageStart);
		const pageChunk = indexHtml.slice(pageStart, pageEnd);
		assert.match(pageChunk, /id="compose-form"/);
	});

	it("hero meta pills sit below the contact card, not inside it", () => {
		const pageStart = indexHtml.indexOf('<section id="page"');
		const pageEnd = indexHtml.indexOf("</section>", pageStart);
		const pageChunk = indexHtml.slice(pageStart, pageEnd);
		assert.doesNotMatch(pageChunk, /class="compose-pills compose-pills-meta"/);
		assert.doesNotMatch(pageChunk, /id="face-linkedin"/);
		const heroChunk = heroSectionChunk(indexHtml);
		assert.match(heroChunk, /class="hero-meta compose-pills-wrap"/);
		assert.match(heroChunk, /class="compose-pills compose-pills-meta"/);
		assert.match(heroChunk, /Mexico City · US Central Hours/);
		assert.match(heroChunk, /id="face-linkedin"/);
	});

	it("two labelled pill contact links with exact hrefs", () => {
		const heroChunk = heroSectionChunk(indexHtml);
		assert.match(
			heroChunk,
			/id="face-linkedin"[^>]*href="https:\/\/www\.linkedin\.com\/in\/peter-gilham\/"[^>]*aria-label="LinkedIn profile"/,
		);
		assert.match(
			heroChunk,
			/id="face-github"[^>]*href="https:\/\/github\.com\/petedevop"[^>]*aria-label="GitHub profile"/,
		);
		assert.equal((heroChunk.match(/hero-stat-link/g) || []).length, 3);
		assert.match(
			heroChunk,
			/id="face-cv" href="\/cv\/Peter-Gilham-CV\.pdf" data-cv/,
		);
	});

	it("hero portrait uses responsive webp with exact alt", () => {
		assert.match(indexHtml, /portrait-400\.v2\.webp/);
		assert.match(indexHtml, /portrait-640\.v2\.webp/);
		assert.match(indexHtml, /alt="Portrait of Peter Gilham"/);
		assert.match(
			indexHtml,
			/width="640"[^>]*height="800"|height="800"[^>]*width="640"/,
		);
	});

	it("footer Message jumps to the compose box", () => {
		assert.match(
			indexHtml,
			/<footer class="site-footer">[\s\S]*?<a href="#page"[^>]*aria-label="Page Pete — send me a message"[^>]*>Page Pete</,
		);
	});

	it("primary nav labels and section anchors", () => {
		const headerEnd = indexHtml.indexOf(
			"</header>",
			indexHtml.indexOf("site-header"),
		);
		const header = indexHtml.slice(
			indexHtml.indexOf('<header class="site-header"'),
			headerEnd,
		);
		assert.match(header, /href="#services"[^>]*>Track record</);
		assert.match(header, /href="#faq"[^>]*>FAQ</);
		assert.match(
			header,
			/href="#page"[^>]*aria-label="Page Pete — send me a message"[^>]*>Page Pete</,
		);
		assert.match(
			header,
			/href="#cv"[^>]*aria-label="CV — experience and download"[^>]*>CV</,
		);
		assert.match(
			header,
			/href="https:\/\/cal\.com\/pagerpete\/chat"[^>]*data-book[^>]*aria-label="Book a call with Pete"[^>]*>Book a Call</,
		);
	});

	it("hero sell copy and Hire Pete contact card", () => {
		assert.match(
			indexHtml,
			/id="hero-title"[^>]*class="hero-title"><span class="hero-title-line">I fix outages<\/span> <span class="hero-title-line">so they stay fixed<\/span><\/h1>\s*<p class="hero-lede">DevOps engineer with 20 years keeping production up, from trading floors and global banks to crypto\. I fix the outage, find out why it happened and make sure it doesn't happen twice\. Based in Mexico City, working US Central hours\.<\/p>/,
		);
		assert.match(indexHtml, /class="hero-chip">20 years in production</);
		assert.match(
			indexHtml,
			/class="hero-chip">Mexico City · US Central Hours</,
		);
		assert.match(indexHtml, /class="hero-chip">Banks, trading and crypto</);
		assert.doesNotMatch(indexHtml, /fractional/i);
		assert.doesNotMatch(indexHtml, /class="hero-proof meta"/);
		assert.match(indexHtml, /<span class="hero-stat">24\/7 on call<\/span>/);
		assert.match(indexHtml, /Ships with AI, reviewed by hand/);
		assert.match(
			indexHtml,
			/id="hero-book"[^>]*href="https:\/\/cal\.com\/pagerpete\/chat"[^>]*data-book>Book a Call</,
		);
		assert.match(
			indexHtml,
			/id="hero-book"[\s\S]*?<a class="btn" href="\/">Data for AI<\/a>/,
		);
		assert.doesNotMatch(indexHtml, /recruiters/);
		assert.doesNotMatch(
			indexHtml,
			/full-time|Immediate start|no notice period/i,
		);
		assert.match(indexHtml, /class="hero-previously meta"/);
		assert.match(indexHtml, /class="hero-previously-name">Paradigm<\/span> · /);
		assert.doesNotMatch(indexHtml, /hero-previously-name">Paradigm \(Blink\)/);
		assert.match(
			indexHtml,
			/class="hero-previously-name">Credit Suisse<\/span> · <span class="hero-previously-name">Barclays Capital<\/span><\/p>/,
		);
		assert.doesNotMatch(
			indexHtml,
			/hero-previously[\s\S]*hero-previously-name">(?:Sky|BAE)</,
		);
		assert.doesNotMatch(indexHtml, /compose-pills-previously/);
		// Booking links: nav, hero, FAQ, footer.
		assert.equal((indexHtml.match(/data-book\b/g) || []).length, 4);
		assert.match(
			indexHtml,
			/class="hero-eyebrow-name">Peter Gilham<\/span><span class="hero-eyebrow-role">DevOps Engineer<\/span>/,
		);
		assert.match(homeCss, /\.hero-chips\s*\{[^}]*display:\s*flex/s);
		assert.match(
			homeCss,
			/\.hero-previously-name\s*\{[^}]*white-space:\s*nowrap/s,
		);
		const desc =
			indexHtml.match(/<meta name="description" content="([^"]+)">/)?.[1] ?? "";
		assert.match(
			desc,
			/^DevOps engineer with 20 years keeping production up, from global banks and trading desks to crypto\. I fix outages so they stay fixed\. Based in Mexico City, working US Central hours\.$/,
		);
		assert.ok(
			desc.replace(/&amp;/g, "&").length <= 200,
			`meta description too long: ${desc.length}`,
		);
		assert.match(indexHtml, /British English/);
		assert.doesNotMatch(indexHtml, /Born in England/);
		assert.doesNotMatch(indexHtml, /Working remotely/);
		assert.match(indexHtml, /href="#compose-need">Page Pete</);
		assert.match(indexHtml, /id="page-title"[^>]*>[\s\S]*Page Pete/);
		assert.match(indexHtml, /I reply the same day/);
	});

	it("no hero CV/PDF shortcut buttons", () => {
		const pageStart = indexHtml.indexOf('<section id="page"');
		const pageChunk = indexHtml.slice(
			pageStart,
			indexHtml.indexOf("</section>", pageStart),
		);
		assert.doesNotMatch(pageChunk, /href="#cv"/);
	});

	it("cv section is always visible; board fold is open", () => {
		const cv = indexHtml.slice(
			indexHtml.indexOf('<section id="cv"'),
			indexHtml.indexOf('<section id="faq"'),
		);
		assert.match(cv, /<div class="cv-wrap">[\s\S]*<header class="cv-header">/);
		assert.doesNotMatch(cv, /Read full CV/);
		assert.doesNotMatch(cv, /Show less/);
		assert.doesNotMatch(cv, /#cv[\s\S]*details class="scene-fold"/);
		assert.match(
			indexHtml,
			/id="board"[^>]*>[\s\S]*<details class="scene-fold" open>/,
		);
	});

	it("CV PDF pill sits beside the section header (not inside a summary)", () => {
		const cv = indexHtml.slice(
			indexHtml.indexOf('<section id="cv"'),
			indexHtml.indexOf('<section id="faq"'),
		);
		const pill = cv.indexOf('class="cv-download-pill');
		assert.ok(pill > 0);
		assert.ok(pill < cv.indexOf("<header"));
		assert.doesNotMatch(cv, /cv-download-row/);
		assert.equal(
			(cv.match(/data-cv href="\/cv\/Peter-Gilham-CV\.pdf"/g) || []).length,
			1,
		);
	});

	it("compose send button present with sales label", () => {
		assert.match(indexHtml, /id="compose-send"[^>]*>Send</);
	});

	it("compose has a labelled reply-contact field and a hidden honeypot", () => {
		const pageStart = indexHtml.indexOf('<section id="page"');
		const pageChunk = indexHtml.slice(
			pageStart,
			indexHtml.indexOf("</section>", pageStart),
		);
		assert.match(
			pageChunk,
			/<label class="visually-hidden" for="compose-contact">Reply to</,
		);
		assert.match(
			pageChunk,
			/<label class="visually-hidden" for="compose-need">Message</,
		);
		assert.match(pageChunk, /id="compose-need"[^>]*aria-label="Message"/);
		assert.match(pageChunk, /id="compose-contact"[^>]*aria-label="Reply to"/);
		assert.match(pageChunk, /id="compose-contact"[^>]*name="email"/);
		assert.match(pageChunk, /id="compose-contact"[^>]*inputmode="email"/);
		assert.match(
			pageChunk,
			/id="compose-contact"[^>]*placeholder="you@company\.com or @handle"/,
		);
		assert.match(
			pageChunk,
			/id="compose-need"[^>]*placeholder="On-call cover, a rescue, or data for your AI\?"/,
		);
		assert.match(pageChunk, /data-copy-email/);
		assert.doesNotMatch(pageChunk, /phone/i);
		assert.match(
			pageChunk,
			/class="compose-hp" aria-hidden="true"[\s\S]*id="compose-website"[^>]*tabindex="-1"/,
		);
		assert.match(pageChunk, /class="direct-actions direct-actions--compact"/);
		assert.doesNotMatch(pageChunk, /class="direct-label/);
		assert.doesNotMatch(pageChunk, /class="compose-privacy/);
	});

	it("payments tooltip uses aria-describedby", () => {
		assert.match(indexHtml, /id="pay-tip-btn"[^>]*aria-describedby="pay-tip"/);
		assert.match(
			indexHtml,
			/id="pay-tip"[^>]*class="face-pay-tip face-prev-tip"[\s\S]*face-prev-label">US<\/span>[\s\S]*ACH[\s\S]*face-prev-label">EU<\/span>[\s\S]*SEPA[\s\S]*deel\.com/,
		);
	});

	// Mexico City appears only as the location line: "based in Mexico City",
	// "Mexico City · US Central Hours", or the FAQ answer. Never "living in".
	it("public HTML mentions Mexico only as the location line", () => {
		const allowed = [
			'title="Based in Mexico City"',
			"based in Mexico City",
			"Based in Mexico City",
			"I’m based in Mexico City",
			"Mexico City · US Central Hours",
			"Mexico City, US Central hours",
		];
		for (const file of publicHtmlFiles(path.join(ROOT, "public"))) {
			let html = readFileSync(file, "utf8");
			for (const phrase of allowed) html = html.split(phrase).join("");
			assert.doesNotMatch(html, /Mexico/i, path.relative(ROOT, file));
		}
		for (const file of publicHtmlFiles(path.join(ROOT, "public"))) {
			assert.doesNotMatch(
				readFileSync(file, "utf8"),
				/living in Mexico/i,
				path.relative(ROOT, file),
			);
		}
	});

	it("payments tooltip opens via JS classes", () => {
		assert.match(homeCss, /\.face-pay\.is-pointer-hover \.face-pay-tip/);
		assert.match(homeCss, /\.face-pay-tip\s*\{[^}]*display:\s*none/);
		assert.doesNotMatch(homeCss, /\.face-pay-hover:hover \.face-pay-tip/);
	});

	it("compose meta pills are grouped without row-list hairlines", () => {
		assert.match(
			homeCss,
			/\.page-home \.compose-pills-meta > \.compose-pills-meta-group/,
		);
		assert.match(
			homeCss,
			/\.page-home \.compose-pills\.row-list\s*\{[^}]*border:\s*0/s,
		);
		const metaStart = indexHtml.indexOf(
			'class="compose-pills compose-pills-meta"',
		);
		const metaEnd = indexHtml.indexOf("</ul>", metaStart);
		const metaChunk = indexHtml.slice(metaStart, metaEnd);
		assert.doesNotMatch(metaChunk, /row-list/);
		assert.equal((metaChunk.match(/<li/g) || []).length, 1);
	});

	it("compose pills: How to Pay beside British English; links in the foot row", () => {
		const heroChunk = heroSectionChunk(indexHtml);
		assert.match(heroChunk, /compose-pills-meta/);
		assert.match(heroChunk, /compose-pills-foot/);
		const metaStart = heroChunk.indexOf("compose-pills-meta");
		const metaEnd = heroChunk.indexOf("</ul>", metaStart);
		const metaChunk = heroChunk.slice(metaStart, metaEnd);
		assert.match(metaChunk, /British English/);
		assert.match(metaChunk, /id="pay-tip-btn"/);
		const footStart = heroChunk.indexOf("compose-pills-foot");
		const footEnd = heroChunk.indexOf("</ul>", footStart);
		const footChunk = heroChunk.slice(footStart, footEnd);
		assert.match(footChunk, /Ships with AI, reviewed by hand/);
		assert.match(footChunk, /id="face-linkedin"/);
		assert.match(footChunk, /id="face-github"/);
		assert.doesNotMatch(footChunk, /id="pay-tip-btn"/);
	});

	it("race game shell ids preserved", () => {
		for (const id of ["race-game", "race-live"]) {
			assert.match(indexHtml, new RegExp(`id="${id}"`));
		}
		assert.match(indexHtml, /id="board-title"[^>]*>Live Ethereum RPC latency</);
		// CEO-readable hook + unnumbered steps above the race clock.
		assert.match(
			indexHtml,
			/class="race-board-lede">Eight public Ethereum servers, measured every 60 seconds\.<\/p>/,
		);
		assert.doesNotMatch(indexHtml, /Check the form, pick a horse and bet/);
		assert.match(
			indexHtml,
			/class="race-board-sub meta">Live latency from public RPC endpoints<\/p>\s*<p class="race-board-sub meta">Measured the way I watch production\.<\/p>/,
		);
		assert.doesNotMatch(indexHtml, /play money, no sign-up/);
		assert.doesNotMatch(indexHtml, /class="race-steps"/);
		assert.doesNotMatch(indexHtml, /race-step-n/);
		assert.match(
			indexHtml,
			/class="site-brand"[^>]*aria-label="Pager Pete, home"/,
		);
		// “About the race” toggle is injected under the track in race-view.js.
		const viewSrc = _raceViewJs;
		assert.match(
			viewSrc,
			/id="race-info-toggle"[^>]*aria-controls="race-info"/,
		);
		assert.match(viewSrc, /race-clock/);
		const raceShell =
			viewSrc.match(/export function ensureRaceShell[\s\S]*?^}/m)?.[0] ?? "";
		assert.match(raceShell, /race-raise-pill/);
		assert.match(
			indexHtml,
			/<\/details>\s*<div id="race-info" class="race-info"/,
		);
		assert.match(indexHtml, /class="race-info-title">The runners</);
		assert.doesNotMatch(indexHtml, /class="race-info-title">The optional toy</);
		assert.match(indexHtml, /class="race-info-title">The measurement</);
		assert.match(
			indexHtml,
			/class="proof-refs meta">References from Theo Powers \(Blink\), Flora Sun \(Gnosis\), AJ Milne \(Algorand\) and Greg Cross \(Credit Suisse\)/,
		);
		assert.match(indexHtml, /fast, reliable systems for trading desks/);
	});

	it("no inline style= on home", () => {
		assert.doesNotMatch(indexHtml, /style="/);
	});

	it("no scroll locking: native scrolling, restoration and overscroll; sticky-header scroll margin", () => {
		assert.doesNotMatch(
			siteCss + homeCss,
			/scroll-snap|overscroll-behavior-y|html\s*\{[^}]*scroll-behavior/s,
		);
		const mainJs = readFileSync(path.join(ROOT, "public/js/main.js"), "utf8");
		assert.doesNotMatch(
			mainJs,
			/scrollRestoration|pinTopOnRefresh|#screen-hero/,
		);
		assert.doesNotMatch(indexHtml, /scroll-boot/);
		assert.doesNotMatch(mainJs, /services-chapter--offer/);
		// Every section (and the services screens) lands below the sticky header.
		assert.match(
			homeCss,
			/\.page-home \.scene,[^{]*\.page-home \.services-chapter\s*\{\s*scroll-margin-top:\s*calc\(var\(--header-height\) \+ var\(--space-3\)\)/,
		);
	});

	it("FAQ layout smoke + Hire Pete CTA + race clock shell stay present", () => {
		const faq = indexHtml.slice(
			indexHtml.indexOf('<section id="faq"'),
			indexHtml.indexOf('<section id="board"'),
		);
		assert.ok((faq.match(/<details class="faq-item"/g) || []).length >= 4);
		assert.match(faq, /class="faq-list"/);
		assert.match(homeCss, /\.faq-list\s*\{[^}]*align-items:\s*stretch/);
		assert.match(
			indexHtml,
			/href="#page"[^>]*aria-label="Page Pete — send me a message"[^>]*>Page Pete</,
		);
		assert.match(indexHtml, /id="board"/);
		assert.match(_raceViewJs, /class="race-clock" role="timer"/);
		assert.doesNotMatch(_raceViewJs, /race-lock-in/);
	});
});
