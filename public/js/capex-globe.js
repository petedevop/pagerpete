// @ts-check
/**
 * 3D night-time map of the contiguous US: camera sweep, one light column per campus.
 * (File name kept from the earlier globe so build, size and CSP wiring stay put.)
 */
import * as THREE from "three";
import { MapControls } from "three/examples/jsm/controls/MapControls.js";
import { formatBn, formatGw, formatMonth, parseHash, serialiseHash, siteCapexBn, siteIsTroubled, siteOperatingMw, sitePlannedMw, statusColor } from "./capex-render.js?v=0c245a3cc9c6";
import { prefersReducedMotion } from "./motion.js?v=439279e0bba4";

/** @typedef {import("./capex-render.js").CapexSite} CapexSite */

/** @typedef {object} MapPayload
 * @property {CapexSite[]} sites
 * @property {import("./capex-render.js").CapexGenerator[]} generators
 * @property {import("./capex-render.js").CapexNuclearDeal[]} nuclear_deals
 * @property {{ month: string, usd_bn: number }[]} construction_spend
 */

// Must match BBOX in scripts/build-capex-usmap.mjs.
const BOUNDS = { w: -126, s: 23, e: -65, n: 50.5 };
const KX = Math.cos((38 * Math.PI) / 180);
const MAP_W = (BOUNDS.e - BOUNDS.w) * KX;
const MAP_H = BOUNDS.n - BOUNDS.s;
const INTRO_MS = 5200;
const TOUR_MS = 3600;

/** @param {number} lat @param {number} lon */
const project = (lat, lon) => new THREE.Vector3((lon - (BOUNDS.w + BOUNDS.e) / 2) * KX, 0, (BOUNDS.s + BOUNDS.n) / 2 - lat);

const ease = (/** @type {number} */ t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const clamp01 = (/** @type {number} */ t) => Math.min(1, Math.max(0, t));

/** Fixed dark-theme tokens: the map is a night scene in both page themes. Amber means live power. */
function palette() {
	const style = getComputedStyle(document.documentElement);
	const read = (/** @type {string} */ k) => style.getPropertyValue(k).trim();
	return {
		"status-ok": read("--accent-dark"),
		"status-warn": read("--n-0"),
		"status-crit": read("--crit-dark"),
		accent: read("--n-500"),
		"text-muted": read("--n-0"),
		text: read("--n-0"),
	};
}

/** @param {(ctx: CanvasRenderingContext2D, size: number) => void} draw */
function canvasTexture(draw) {
	const canvas = document.createElement("canvas");
	canvas.width = canvas.height = 128;
	const ctx = canvas.getContext("2d");
	if (ctx) draw(ctx, 128);
	return new THREE.CanvasTexture(canvas);
}

/** @param {string} tag @param {string} [cls] @param {string} [text] */
function el(tag, cls, text) {
	const node = document.createElement(tag);
	if (cls) node.className = cls;
	if (text != null) node.textContent = text;
	return node;
}

/** @param {string} label @param {() => void} onClick */
function button(label, onClick) {
	const b = /** @type {HTMLButtonElement} */ (el("button", "capex-map-btn", label));
	b.type = "button";
	b.addEventListener("click", onClick);
	return b;
}

/** @param {CapexSite} s */
const summary = (s) => `${s.mw_operating ? `${formatGw(s.mw_operating)} live` : "Nothing live yet"} of ${formatGw(sitePlannedMw(s))}`;

/** @param {HTMLElement} mount @param {MapPayload} data */
function createMap(mount, data) {
	const colours = palette();
	const reduce = prefersReducedMotion();
	const box = /** @type {HTMLElement} */ (mount.parentElement);

	const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
	renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
	mount.append(renderer.domElement);
	const scene = new THREE.Scene();
	const camera = new THREE.PerspectiveCamera(35, 16 / 9, 0.1, 400);

	const controls = new MapControls(camera, renderer.domElement);
	controls.enableDamping = true;
	controls.enableZoom = false;
	controls.minDistance = 6;
	controls.maxDistance = 90;
	controls.maxPolarAngle = 1.2;
	// Vertical swipes keep scrolling the page on touch screens.
	renderer.domElement.style.touchAction = "pan-y";
	controls.touches = { ONE: /** @type {any} */ (null), TWO: THREE.TOUCH.DOLLY_PAN };

	// --- ground -------------------------------------------------------------
	const ground = new THREE.Mesh(new THREE.PlaneGeometry(MAP_W, MAP_H), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
	ground.rotation.x = -Math.PI / 2;
	ground.renderOrder = -2;
	scene.add(ground);

	// --- shared light textures ----------------------------------------------
	const glowTex = canvasTexture((ctx, n) => {
		const g = ctx.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
		g.addColorStop(0, "rgba(255,255,255,1)");
		g.addColorStop(0.25, "rgba(255,255,255,0.45)");
		g.addColorStop(1, "rgba(255,255,255,0)");
		ctx.fillStyle = g;
		ctx.fillRect(0, 0, n, n);
	});
	const fadeTex = canvasTexture((ctx, n) => {
		const g = ctx.createLinearGradient(0, 0, 0, n);
		g.addColorStop(0, "#000");
		g.addColorStop(1, "#fff");
		ctx.fillStyle = g;
		ctx.fillRect(0, 0, n, n);
	});
	const unitColumn = (/** @type {number} */ r) => new THREE.CylinderGeometry(r, r, 1, 16, 1, true).translate(0, 0.5, 0);
	const coreGeo = unitColumn(0.08);
	const shellGeo = unitColumn(0.045);
	const haloGeo = unitColumn(0.22);
	const hitGeo = unitColumn(0.5);
	const flatGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
	const ringGeo = new THREE.RingGeometry(0.86, 1, 48).rotateX(-Math.PI / 2);
	const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };

	// --- campuses -----------------------------------------------------------
	const maxMw = Math.max(1, ...data.sites.map((s) => sitePlannedMw(s)));
	const towers = data.sites.map((site) => {
		const group = new THREE.Group();
		group.position.copy(project(site.lat, site.lon));
		const height = 0.8 + Math.sqrt(sitePlannedMw(site) / maxMw) * 5.2;
		// The solid part is live power; the pale shaft above it is what's still to be built.
		const live = height * Math.sqrt(clamp01(siteOperatingMw(site) / (sitePlannedMw(site) || 1)));
		const shell = new THREE.Mesh(shellGeo, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: live ? 0.5 : 0.85 }));
		const core = new THREE.Mesh(coreGeo, new THREE.MeshBasicMaterial({ transparent: true }));
		const halo = new THREE.Mesh(haloGeo, new THREE.MeshBasicMaterial({ ...additive, alphaMap: fadeTex, opacity: live ? 0.34 : 0.07, side: THREE.DoubleSide }));
		const pool = new THREE.Mesh(flatGeo, new THREE.MeshBasicMaterial({ ...additive, map: glowTex, opacity: live ? 0.45 : 0.14 }));
		pool.position.y = 0.02;
		pool.scale.setScalar(1.2 + height * 0.45);
		const cap = new THREE.Sprite(new THREE.SpriteMaterial({ ...additive, map: glowTex }));
		const hit = new THREE.Mesh(hitGeo, new THREE.MeshBasicMaterial({ visible: false }));
		hit.userData.site = site;
		const ring = siteIsTroubled(site) ? new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ ...additive, color: colours["status-crit"] })) : null;
		if (ring) {
			ring.position.y = 0.04;
			group.add(ring);
		}
		group.add(core, shell, halo, pool, cap, hit);
		scene.add(group);
		// West-to-east stagger so columns rise as the camera sweeps across.
		const delay = 0.12 + 0.55 * clamp01((site.lon - BOUNDS.w) / (BOUNDS.e - BOUNDS.w));
		return { site, group, core, shell, halo, pool, cap, hit, ring, height, live, delay, grow: 0, shown: true };
	});

	// --- power layers ---------------------------------------------------------
	const layers = { gas: new THREE.Group(), nuclear: new THREE.Group() };
	const gasGeo = new THREE.BoxGeometry(0.16, 0.16, 0.16);
	const gas = (data.generators || [])
		.filter((g) => g.near_site)
		.map((g) => {
			const m = new THREE.Mesh(gasGeo, new THREE.MeshBasicMaterial({ color: colours.accent }));
			m.position.copy(project(g.lat, g.lon)).setY(0.12);
			m.userData = { near: g.near_site, label: g.name, detail: `Gas generation · ${formatGw(g.mw)} · ${g.status}` };
			layers.gas.add(m);
			return m;
		});
	const nukeGeo = new THREE.OctahedronGeometry(0.34);
	const nukes = (data.nuclear_deals || []).map((n) => {
		const m = new THREE.Mesh(nukeGeo, new THREE.MeshBasicMaterial({ color: colours.text, wireframe: true }));
		m.position.copy(project(n.lat, n.lon)).setY(0.7);
		m.userData = { label: n.name, detail: `Nuclear deal · ${formatGw(n.mw)} · ${n.buyer}` };
		layers.nuclear.add(m);
		return m;
	});
	scene.add(layers.gas, layers.nuclear);

	// --- overlay --------------------------------------------------------------
	const overlay = el("div", "capex-map-overlay");
	const tip = el("div", "capex-map-tip");
	tip.hidden = true;
	const card = el("div", "capex-map-card");
	card.hidden = true;
	const headline = el("p", "capex-map-headline");
	headline.setAttribute("aria-live", "polite");
	const labels = [...towers]
		.sort((a, b) => siteCapexBn(b.site) - siteCapexBn(a.site))
		.slice(0, 8)
		.map((t) => {
			const node = el("button", "capex-map-label", `${t.site.name} ${formatBn(siteCapexBn(t.site))}`);
			/** @type {HTMLButtonElement} */ (node).type = "button";
			node.addEventListener("click", () => select(t));
			overlay.append(node);
			return { tower: t, node };
		});
	overlay.append(headline, tip, card);
	box.append(overlay);

	// --- camera ---------------------------------------------------------------
	const homeTarget = new THREE.Vector3(0, 0, 1.2);
	/** @typedef {{ target: THREE.Vector3, distance: number, polar: number, azimuth: number }} View */
	/** @param {View} v */
	function aim(v) {
		controls.target.copy(v.target);
		camera.position.setFromSphericalCoords(v.distance, v.polar, v.azimuth).add(v.target);
		camera.lookAt(v.target);
	}
	const current = () => ({
		target: controls.target.clone(),
		distance: camera.position.distanceTo(controls.target),
		polar: controls.getPolarAngle(),
		azimuth: controls.getAzimuthalAngle(),
	});
	const home = () => {
		const half = Math.tan((camera.fov * Math.PI) / 360);
		return { target: homeTarget.clone(), distance: (MAP_W * 0.5) / (half * camera.aspect), polar: 0.66, azimuth: 0 };
	};

	/** @type {{ from: View, to: View, start: number, ms: number } | null} */
	let flight = null;
	/** @param {View} to @param {number} ms */
	function fly(to, ms) {
		if (reduce || !ms) {
			flight = null;
			aim(to);
			return;
		}
		flight = { from: current(), to, start: performance.now(), ms };
	}

	let introStart = 0;
	let idle = true;
	let idleStart = 0;
	/** @type {ReturnType<typeof setInterval> | undefined} */
	let tour;
	const stopTour = () => {
		clearInterval(tour);
		tour = undefined;
	};
	function takeOver() {
		idle = false;
		stopTour();
		flight = null;
		if (introStart && introStart !== Number.NEGATIVE_INFINITY) introStart = Number.NEGATIVE_INFINITY;
	}

	/** @param {(typeof towers)[number]} t */
	function select(t, ms = 1400) {
		idle = false;
		introStart = Number.NEGATIVE_INFINITY;
		const s = t.site;
		fly({ target: t.group.position.clone(), distance: 14, polar: 0.95, azimuth: (s.lon + 96) * -0.006 }, ms);
		card.replaceChildren();
		card.append(el("p", "capex-map-card-title", s.name), el("p", "capex-map-card-meta", `${s.operator || "Operator not disclosed"} · ${s.state}`));
		const list = el("dl", "capex-map-facts");
		const facts = [
			["Status", s.status],
			["Live", s.mw_operating ? formatGw(Number(s.mw_operating)) : "None yet"],
			["Full build", formatGw(sitePlannedMw(s))],
			["Spent", siteCapexBn(s) ? formatBn(siteCapexBn(s)) : "Nothing live yet"],
			["Announced", s.announced ? formatMonth(String(s.announced)) : "—"],
			["Tenants", (s.tenants || []).join(", ") || "—"],
		];
		for (const [k, v] of facts) list.append(el("dt", "", k), el("dd", "", v));
		const close = button("Close", () => {
			stopTour();
			card.hidden = true;
			fly(home(), 1400);
		});
		card.append(list, close);
		card.hidden = false;
	}

	// --- pointer --------------------------------------------------------------
	const ray = new THREE.Raycaster();
	const pointer = new THREE.Vector2();
	/** @param {PointerEvent} ev */
	function pick(ev) {
		const r = renderer.domElement.getBoundingClientRect();
		pointer.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
		ray.setFromCamera(pointer, camera);
		const targets = [...towers.filter((t) => t.shown).map((t) => t.hit), ...(layers.gas.visible ? gas.filter((m) => m.visible) : []), ...(layers.nuclear.visible ? nukes : [])];
		return { hit: ray.intersectObjects(targets, false)[0]?.object, x: ev.clientX - r.left, y: ev.clientY - r.top, width: r.width };
	}
	let downAt = { x: 0, y: 0 };
	renderer.domElement.addEventListener("pointerdown", (ev) => {
		downAt = { x: ev.clientX, y: ev.clientY };
		takeOver();
		// Wheel zoom only after a click, so scrolling past the map never traps the page.
		controls.enableZoom = true;
	});
	renderer.domElement.addEventListener("pointerup", (ev) => {
		if (Math.hypot(ev.clientX - downAt.x, ev.clientY - downAt.y) > 6) return;
		const { hit } = pick(ev);
		const tower = towers.find((t) => t.hit === hit);
		if (tower) select(tower);
	});
	renderer.domElement.addEventListener("pointermove", (ev) => {
		const { hit, x, y, width } = pick(ev);
		renderer.domElement.style.cursor = hit ? "pointer" : "grab";
		tip.hidden = !hit;
		if (!hit) return;
		const site = /** @type {CapexSite | undefined} */ (hit.userData.site);
		tip.replaceChildren(el("strong", "", site ? site.name : hit.userData.label), el("span", "", site ? summary(site) : hit.userData.detail));
		tip.style.left = `${Math.min(x + 14, width - 230)}px`;
		tip.style.top = `${y + 14}px`;
	});
	renderer.domElement.addEventListener("pointerleave", () => {
		tip.hidden = true;
		controls.enableZoom = false;
	});

	// --- filters --------------------------------------------------------------
	/** @param {{ filters: any, colourBy: string, month: string | null }} state */
	function update({ filters, colourBy, month }) {
		const visible = new Set();
		let mw = 0;
		let capex = 0;
		for (const t of towers) {
			const s = t.site;
			t.shown = !((filters.status && s.status !== filters.status) || (filters.state && s.state !== filters.state) || (filters.ticker && !(s.tickers || []).includes(filters.ticker)) || (filters.troubled && !siteIsTroubled(s)) || (month && s.announced && String(s.announced).slice(0, 7) > month));
			if (t.shown) {
				visible.add(s.id);
				mw += siteOperatingMw(s);
				capex += siteCapexBn(s);
			}
			const scale = colourBy === "mw" ? sitePlannedMw(s) / 2000 : colourBy === "capex" ? siteCapexBn(s) / 20 : null;
			const key = scale == null ? statusColor(s.status) : scale > 0.66 ? "status-ok" : scale > 0.33 ? "status-warn" : "accent";
			t.shell.material.color.set(colours[scale == null && key === "status-ok" ? "text" : key]);
			for (const mesh of [t.core, t.halo, t.pool, t.cap]) /** @type {any} */ (mesh.material).color.set(colours[key]);
		}
		for (const m of gas) m.visible = visible.has(m.userData.near);
		headline.textContent = `${visible.size} campuses · ${formatGw(mw)} live · $${Math.round(capex)}B spent`;
	}

	// --- loop -----------------------------------------------------------------
	const spot = new THREE.Vector3();
	function placeLabels(/** @type {boolean} */ ready) {
		/** @type {DOMRect[]} */
		const taken = [];
		const { clientWidth: w, clientHeight: h } = mount;
		for (const { tower, node } of labels) {
			spot
				.copy(tower.group.position)
				.setY(tower.height + 0.35)
				.project(camera);
			const x = ((spot.x + 1) / 2) * w;
			const y = ((1 - spot.y) / 2) * h;
			const inView = reduce || (spot.z < 1 && x > 40 && x < w - 40 && y > 34 && y < h - 8);
			node.hidden = !(ready && tower.shown && card.hidden && inView);
			if (node.hidden) continue;
			node.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
			const r = node.getBoundingClientRect();
			node.hidden = taken.some((o) => r.left < o.right && r.right > o.left && r.top < o.bottom && r.bottom > o.top);
			if (!node.hidden) taken.push(r);
		}
	}

	let last = performance.now();
	function frame(/** @type {number} */ now) {
		const dt = Math.min(0.05, (now - last) / 1000);
		last = now;
		const intro = introStart ? clamp01((now - introStart) / INTRO_MS) : 0;
		if (introStart && intro < 1 && flight === null) {
			// Sweep: low over the Pacific looking east, then up and out to the whole country.
			const k = ease(intro);
			const end = home();
			const start = { target: project(37, -117), distance: end.distance * 0.3, polar: 1.34, azimuth: -1.2 };
			const lift = Math.sin(Math.PI * k) * 0.12;
			aim({
				target: start.target.clone().lerp(end.target, k),
				distance: THREE.MathUtils.lerp(start.distance, end.distance, k),
				polar: THREE.MathUtils.lerp(start.polar, end.polar, k) + lift,
				azimuth: THREE.MathUtils.lerp(start.azimuth, end.azimuth, k),
			});
		} else if (flight) {
			const k = ease(clamp01((now - flight.start) / flight.ms));
			const { from, to } = flight;
			aim({
				target: from.target.clone().lerp(to.target, k),
				distance: THREE.MathUtils.lerp(from.distance, to.distance, k),
				polar: THREE.MathUtils.lerp(from.polar, to.polar, k),
				azimuth: THREE.MathUtils.lerp(from.azimuth, to.azimuth, k),
			});
			if (now - flight.start >= flight.ms) flight = null;
		} else if (idle && intro === 1 && !reduce) {
			idleStart ||= now;
			aim({ ...home(), azimuth: Math.sin((now - idleStart) / 7000) * 0.14 });
		} else {
			controls.update(dt);
		}

		for (const t of towers) {
			const goal = t.shown ? (reduce ? 1 : clamp01((intro - t.delay) / 0.3)) : 0;
			t.grow = reduce ? goal : THREE.MathUtils.damp(t.grow, goal, 9, dt);
			const h = Math.max(0.001, t.height * t.grow);
			const lit = Math.max(0.001, t.live * t.grow);
			t.core.scale.y = lit;
			t.core.visible = t.live > 0;
			t.shell.scale.y = h;
			t.halo.scale.y = (t.live ? lit : h) * 1.04;
			t.hit.scale.y = Math.max(0.5, h);
			t.cap.position.y = t.live ? lit : h;
			t.cap.scale.setScalar((t.live ? 0.9 : 0.35) * t.grow);
			t.group.visible = t.grow > 0.01;
			if (t.ring) {
				const p = reduce ? 0.5 : (now / 1600 + t.delay) % 1;
				t.ring.scale.setScalar(0.3 + p * 1.6);
				/** @type {any} */ (t.ring.material).opacity = reduce ? 0.8 : 1 - p;
			}
		}
		if (!reduce) for (const m of nukes) m.rotation.y += dt;
		renderer.render(scene, camera);
		placeLabels(intro === 1);
	}

	function resize() {
		const { clientWidth: w, clientHeight: h } = mount;
		if (!w || !h) return;
		renderer.setSize(w, h);
		camera.aspect = w / h;
		camera.updateProjectionMatrix();
		if (idle && (!introStart || now() - introStart >= INTRO_MS)) aim(home());
	}
	const now = () => performance.now();

	return {
		async start() {
			const map = await new THREE.TextureLoader().loadAsync("/img/capex/us-night.webp");
			map.colorSpace = THREE.SRGBColorSpace;
			map.anisotropy = renderer.capabilities.getMaxAnisotropy();
			/** @type {any} */ (ground.material).map = map;
			/** @type {any} */ (ground.material).needsUpdate = true;
			new ResizeObserver(resize).observe(mount);
			resize();
			aim(reduce ? home() : { target: project(37, -117), distance: home().distance * 0.3, polar: 1.2, azimuth: -1.2 });
			// Render only while on screen; the sweep starts the first time the map is properly in view.
			new IntersectionObserver(
				([entry]) => {
					renderer.setAnimationLoop(entry.isIntersecting ? frame : null);
					if (entry.intersectionRatio >= 0.4 && !introStart) introStart = reduce ? Number.NEGATIVE_INFINITY : performance.now();
				},
				{ threshold: [0, 0.4] },
			).observe(box);
			box.dataset.globeReady = "true";
		},
		update,
		select(/** @type {string} */ id) {
			const t = towers.find((x) => x.site.id === id);
			if (!t) return;
			stopTour();
			select(t);
			box.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
		},
		tour() {
			if (tour) {
				stopTour();
				return false;
			}
			const stops = [...towers]
				.filter((t) => t.shown)
				.sort((a, b) => siteCapexBn(b.site) - siteCapexBn(a.site))
				.slice(0, 8);
			if (!stops.length) return false;
			let i = 0;
			select(stops[0], 1800);
			tour = setInterval(() => select(stops[++i % stops.length], 1800), TOUR_MS);
			return true;
		},
		replay() {
			stopTour();
			flight = null;
			card.hidden = true;
			idle = true;
			idleStart = 0;
			controls.enableZoom = false;
			for (const t of towers) t.grow = 0;
			if (reduce) aim(home());
			else introStart = performance.now();
		},
		takeOver,
		setLayer(/** @type {"gas" | "nuclear"} */ name, /** @type {boolean} */ on) {
			layers[name].visible = on;
		},
	};
}

/** @param {MapPayload} data @param {ReturnType<typeof createMap>} map @param {HTMLElement} root */
function createControls(data, map, root) {
	const panel = el("aside", "capex-globe-panel");
	panel.innerHTML = `<div class="capex-map-actions"></div>
<label class="capex-map-timeline">Build-Out Over Time <input type="range" id="capex-spend-month" min="0" max="0" value="0"><output data-capex-spend-label></output></label>
<form class="capex-globe-controls" aria-label="Map filters">
  <label>Colour by <select id="capex-colour-by"><option value="status">Status</option><option value="mw">Full build</option><option value="capex">Money spent</option></select></label>
  <label>Status <select id="capex-filter-status"><option value="">All</option></select></label>
  <label>State <select id="capex-filter-state"><option value="">All</option></select></label>
  <label>Ticker <select id="capex-filter-ticker"><option value="">All</option></select></label>
  <label><input type="checkbox" id="capex-filter-troubled"> Flagged only</label>
  <label><input type="checkbox" id="capex-layer-gas" checked> Gas plants nearby</label>
  <label><input type="checkbox" id="capex-layer-nuclear" checked> Nuclear deals</label>
</form>
<ul class="capex-map-legend">
  <li class="capex-tone-status-ok">Live power</li><li class="capex-tone-status-warn">Still to be built</li>
  <li class="capex-tone-status-crit">Paused or disputed</li><li class="capex-tone-accent">Gas plant</li>
</ul>`;
	root.after(panel);

	const byId = (/** @type {string} */ id) => /** @type {any} */ (panel.querySelector(`#${id}`));
	const statusSel = byId("capex-filter-status");
	const stateSel = byId("capex-filter-state");
	const tickerSel = byId("capex-filter-ticker");
	const troubled = byId("capex-filter-troubled");
	const colourSel = byId("capex-colour-by");
	const slider = byId("capex-spend-month");
	const output = /** @type {HTMLOutputElement} */ (panel.querySelector("[data-capex-spend-label]"));

	const fill = (/** @type {HTMLSelectElement} */ select, /** @type {string[]} */ values) => {
		for (const v of [...new Set(values)].sort()) select.append(new Option(v, v));
	};
	fill(
		statusSel,
		data.sites.map((s) => s.status),
	);
	fill(
		stateSel,
		data.sites.map((s) => s.state),
	);
	fill(
		tickerSel,
		data.sites.flatMap((s) => s.tickers || []),
	);
	const spend = data.construction_spend || [];
	const max = Math.max(0, spend.length - 1);
	slider.max = String(max);
	slider.value = String(max);

	function apply(writeHash = false) {
		const index = Number(slider.value);
		const row = spend[index];
		const month = index < max ? (row?.month ?? null) : null;
		const filters = { status: statusSel.value, state: stateSel.value, ticker: tickerSel.value, troubled: troubled.checked };
		map.update({ filters, colourBy: colourSel.value, month });
		output.textContent = row ? `${formatMonth(row.month)}: US private data centre construction, $${row.usd_bn}B annual rate` : "";
		if (writeHash) {
			const next = serialiseHash({ ...filters, troubled: troubled.checked || undefined, month: month ?? undefined });
			history.replaceState(null, "", next || location.pathname + location.search);
		}
	}

	function readHash() {
		const parsed = parseHash(location.hash);
		statusSel.value = parsed.status || "";
		stateSel.value = parsed.state || "";
		tickerSel.value = parsed.ticker || "";
		troubled.checked = Boolean(parsed.troubled);
		const i = spend.findIndex((r) => r.month === parsed.month);
		slider.value = String(i >= 0 ? i : max);
		apply();
	}

	for (const input of [statusSel, stateSel, tickerSel, troubled, colourSel]) input.addEventListener("change", () => apply(true));

	/** @type {ReturnType<typeof setInterval> | undefined} */
	let playing;
	const stopPlay = () => {
		clearInterval(playing);
		playing = undefined;
		timeline.textContent = "Play Build-Out";
	};
	slider.addEventListener("input", () => {
		stopPlay();
		apply(true);
	});
	const motionOff = prefersReducedMotion();
	const timeline = button(motionOff ? "Step Build-Out" : "Play Build-Out", () => {
		if (playing) return stopPlay();
		if (Number(slider.value) >= max) slider.value = "0";
		apply();
		if (motionOff) {
			slider.value = String(Math.min(max, Number(slider.value) + 1));
			apply(true);
			return;
		}
		timeline.textContent = "Pause";
		playing = setInterval(() => {
			slider.value = String(Number(slider.value) + 1);
			apply();
			if (Number(slider.value) >= max) stopPlay();
		}, 180);
	});
	const tour = button("Tour the Biggest", () => {
		tour.textContent = map.tour() ? "Stop Tour" : "Tour the Biggest";
	});
	panel.querySelector(".capex-map-actions")?.append(
		tour,
		timeline,
		button("Replay Fly-In", () => {
			stopPlay();
			slider.value = String(max);
			apply(true);
			tour.textContent = "Tour the Biggest";
			map.replay();
		}),
	);
	for (const layer of /** @type {const} */ (["gas", "nuclear"])) {
		byId(`capex-layer-${layer}`).addEventListener("change", (/** @type {Event} */ ev) => map.setLayer(layer, /** @type {HTMLInputElement} */ (ev.target).checked));
	}

	readHash();
	window.addEventListener("hashchange", readHash);
}

async function boot() {
	const mount = document.getElementById("capex-globe-mount");
	const box = mount?.parentElement;
	if (!mount || !box) return;
	// Listen before any await so a "Show on map" click that loaded this bundle is not lost.
	let pending = "";
	/** @type {ReturnType<typeof createMap> | null} */
	let map = null;
	document.addEventListener("capex:show-site", (ev) => {
		const id = /** @type {CustomEvent<{ siteId?: string }>} */ (ev).detail?.siteId ?? "";
		if (map) map.select(id);
		else pending = id;
	});

	const res = await fetch(mount.getAttribute("data-globe-json") || "data/capex-globe.json");
	const data = /** @type {MapPayload} */ (await res.json());
	const created = createMap(mount, data);
	await created.start();
	createControls(data, created, box);
	map = created;
	if (pending) map.select(pending);
	if (/localhost|127\.0\.0\.1/.test(location.hostname)) /** @type {any} */ (window).__capexMap = map;
}

boot();
