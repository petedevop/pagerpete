import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	parseTestimonials,
	withTestimonials,
} from "../scripts/prerender-testimonials.mjs";

const MARKED = `before\n        <!-- testimonials:start --><!-- testimonials:end -->\n        after`;

describe("prerender-testimonials", () => {
	it("empty items leave markers adjacent with no section", () => {
		const html = withTestimonials(MARKED, parseTestimonials({ items: [] }));
		assert.match(html, /<!-- testimonials:start --><!-- testimonials:end -->/);
		assert.doesNotMatch(html, /<section/);
		assert.doesNotMatch(html, /What colleagues say/);
	});

	it("unapproved complete item renders nothing", () => {
		const html = withTestimonials(
			MARKED,
			parseTestimonials({
				items: [
					{
						quote: "Nice work.",
						name: "Test Person",
						role: "Engineer",
						company: "Example Co",
						approved: false,
					},
				],
			}),
		);
		assert.match(html, /<!-- testimonials:start --><!-- testimonials:end -->/);
		assert.doesNotMatch(html, /testimonial-card/);
	});

	it("one approved fake item renders escaped text", () => {
		const html = withTestimonials(
			MARKED,
			parseTestimonials({
				items: [
					{
						quote: "Uses <b>tags</b>.",
						name: "Test Person",
						role: "Engineer",
						company: "Example Co",
						approved: true,
					},
				],
			}),
		);
		assert.match(html, /class="testimonial-card"/);
		assert.match(html, /Uses &lt;b&gt;tags&lt;\/b&gt;\./);
		assert.match(html, /What colleagues say/);
		assert.equal((html.match(/testimonial-card/g) || []).length, 1);
	});

	it("five approved items throw", () => {
		const item = {
			quote: "ok",
			name: "Test Person",
			role: "Role",
			company: "Example Co",
			approved: true,
		};
		assert.throws(
			() => parseTestimonials({ items: Array(5).fill(item) }),
			/at most 4/,
		);
	});

	it("missing company throws even when unapproved", () => {
		assert.throws(
			() =>
				parseTestimonials({
					items: [
						{
							quote: "ok",
							name: "Test Person",
							role: "Role",
							company: "",
							approved: false,
						},
					],
				}),
			/needs company/,
		);
	});

	it("321-character quote throws", () => {
		assert.throws(
			() =>
				parseTestimonials({
					items: [
						{
							quote: "x".repeat(321),
							name: "Test Person",
							role: "Role",
							company: "Example Co",
							approved: true,
						},
					],
				}),
			/over 320/,
		);
	});

	it('approved: "yes" throws', () => {
		assert.throws(
			() =>
				parseTestimonials({
					items: [
						{
							quote: "ok",
							name: "Test Person",
							role: "Role",
							company: "Example Co",
							approved: "yes",
						},
					],
				}),
			/approved/,
		);
	});

	it("missing marker throws", () => {
		assert.throws(
			() => withTestimonials("<p>no markers</p>", []),
			/missing testimonials/,
		);
	});
});
