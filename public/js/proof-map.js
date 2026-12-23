// @ts-check
// Spinnable dot-matrix USA for the homepage case study. Plain 2D canvas: no library, no WebGL.
// Loaded by home-proof.js when the section is near the viewport.

/** @typedef {{ name: string, lat: number, lon: number, mw: number, live: number, power: [string, string], row: string[] }} ProofSite */
/** @typedef {{ step: number, west: number, north: number, kx: number, width: number, height: number, rows: string[] }} DotGrid */
/** @typedef {{ dots: DotGrid, sites: ProofSite[] }} ProofData */

const TILT = 0.72;
const WAVE_MS = 1500;
const SWAY = 0.32;
const RISE_MS = 1700;
const HIT_PX = 22;
/** Opacity per dot level: open country, then towns to big cities. */
const DOT_ALPHA = [0.3, 0.45, 0.65, 0.9];

const clamp = (/** @type {number} */ v, /** @type {number} */ lo, /** @type {number} */ hi) => Math.min(hi, Math.max(lo, v));
const easeOut = (/** @type {number} */ t) => 1 - (1 - t) ** 3;

/**
 * @param {HTMLCanvasElement} canvas
 * @param {ProofData} data
 * @param {{ still: boolean, onPick: (i: number) => void, onGrab: () => void }} opts
 */
export function createProofMap(canvas, data, { still, onPick, onGrab }) {
	const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext("2d"));
	const { dots, sites } = data;

	// Ground dots as [x, z] pairs, one list per brightness level.
	const levels = DOT_ALPHA.map((_, level) => {
		/** @type {number[]} */
		const out = [];
		dots.rows.forEach((line, r) => {
			for (let c = 0; c < line.length; c++) {
				if (line[c] === String(level)) out.push((c + (r % 2 ? 1 : 0.5)) * dots.step - dots.width / 2, (r + 0.5) * dots.step - dots.height / 2);
			}
		});
		return out;
	});
	const top = Math.max(...sites.map((s) => s.mw), 1);
	const beams = sites.map((s, i) => {
		const x = (s.lon - dots.west) * dots.kx - dots.width / 2;
		return { i, x, z: dots.north - s.lat - dots.height / 2, h: 0.7 + Math.sqrt(s.mw / top) * 9, lit: Math.sqrt(Math.min(1, s.live / (s.mw || 1))), delay: 0.45 * (x / dots.width + 0.5), foot: [0, 0, 0], mid: [0, 0, 0], tip: [0, 0, 0] };
	});

	let ink = "";
	let accent = "";
	let paper = "";
	let font = "";
	function readTheme() {
		const css = getComputedStyle(canvas);
		[ink, accent, paper, font] = ["--text", "--accent", "--bg", "--font-meta"].map((v) => css.getPropertyValue(v).trim());
	}

	let w = 0;
	let h = 0;
	let yaw = still ? -0.12 : -0.5;
	let spin = 0;
	let selected = 0;
	let moving = !still;
	let visible = false;
	let born = 0;
	let swayFrom = 0;
	let raf = 0;
	let last = 0;
	let grabbed = false;
	let hover = -1;
	let fit = 1;
	let tilt = TILT;
	/** When the ripple from the selected campus began. */
	let wave = Number.NEGATIVE_INFINITY;

	/** Map units to CSS pixels: [x, y, scale]. @param {number} x @param {number} y @param {number} z @param {number[]} out */
	function project(x, y, z, out) {
		const cos = Math.cos(yaw);
		const sin = Math.sin(yaw);
		const rx = x * cos + z * sin;
		const rz = z * cos - x * sin;
		const near = rz * Math.cos(tilt) + y * Math.sin(tilt);
		const k = (fit * 78) / (78 - near);
		out[0] = w / 2 + rx * k;
		out[1] = h * 0.58 - (y * Math.cos(tilt) - rz * Math.sin(tilt)) * k;
		out[2] = k;
		return out;
	}

	const p = [0, 0, 0];
	function draw(/** @type {number} */ now) {
		// The country is wide but shallow: zoom out as it turns side-on so the coasts stay in frame.
		const c = Math.abs(Math.cos(yaw));
		const s = Math.abs(Math.sin(yaw));
		fit = Math.min(w / (48 * c + 30 * s), h / (24.5 * c + 42 * s));
		const age = still ? 1 : clamp((now - born) / RISE_MS, 0, 1);
		ctx.clearRect(0, 0, w, h);
		const from = beams[selected];
		const ripple = still ? 1 : clamp((now - wave) / WAVE_MS, 0, 1);
		ctx.fillStyle = ink;
		levels.forEach((list, level) => {
			ctx.globalAlpha = DOT_ALPHA[level] * Math.min(1, age * 3);
			for (let i = 0; i < list.length; i += 2) {
				// A ripple lifts the ground as it passes out from the selected campus.
				const off = ripple < 1 ? Math.hypot(list[i] - from.x, list[i + 1] - from.z) - ripple * 30 : 9;
				const bump = Math.abs(off) < 3 ? (1 - (off / 3) ** 2) ** 2 * (1 - ripple) : 0;
				project(list[i], bump * 0.9, list[i + 1], p);
				const size = p[2] * (0.1 + level * 0.025 + bump * 0.12);
				ctx.fillRect(p[0] - size / 2, p[1] - size / 2, size, size);
			}
		});

		for (const b of beams) {
			const grow = easeOut(clamp((age - b.delay) / 0.55, 0, 1));
			project(b.x, 0, b.z, b.foot);
			project(b.x, b.h * grow, b.z, b.tip);
			project(b.x, b.h * b.lit * grow, b.z, b.mid);
		}
		// Far beams first, and the selected one over everything.
		const rank = (/** @type {number} */ i) => (i === selected ? 2 : i === hover ? 1 : 0);
		const order = [...beams].sort((a, b) => rank(a.i) - rank(b.i) || a.foot[1] - b.foot[1]);
		ctx.lineCap = "round";
		for (const { i, foot, mid, tip, lit } of order) {
			const on = rank(i) > 0;
			const unit = foot[2];
			// The faint shaft is the full build-out; the lit part inside it is live today.
			stroke(foot, tip, Math.max(1, unit * (on ? 0.16 : 0.1)), on ? 0.75 : 0.42, ink);
			if (lit) {
				const fade = ctx.createLinearGradient(foot[0], foot[1], mid[0], mid[1] - 0.01);
				fade.addColorStop(0, `color-mix(in srgb, ${accent} 12%, transparent)`);
				fade.addColorStop(1, accent);
				stroke(foot, mid, unit * (on ? 1.2 : 0.62), 0.2, fade);
				if (on) stroke(foot, mid, unit * 0.6, 0.4, fade);
				stroke(foot, mid, Math.max(1.4, unit * (on ? 0.28 : 0.2)), 1, fade);
				ball(mid, Math.max(1.2, unit * (on ? 0.24 : 0.14)), accent);
			}
			if (!on) continue;
			ball(tip, Math.max(1.5, unit * 0.2), ink);
			if (i === selected) {
				ctx.globalAlpha = 1;
				ctx.strokeStyle = accent;
				ctx.lineWidth = 1;
				ctx.beginPath();
				ctx.ellipse(foot[0], foot[1], unit * 0.9, unit * 0.9 * Math.sin(tilt), 0, 0, 7);
				ctx.stroke();
			} else if (i !== hover) continue;
			const { name } = sites[i];
			ctx.font = `12px ${font}`;
			const half = ctx.measureText(name).width / 2 + 4;
			const at = /** @type {const} */ ([name, clamp(tip[0], half, w - half), Math.max(16, tip[1] - 12)]);
			ctx.globalAlpha = age;
			ctx.textAlign = "center";
			ctx.lineWidth = 5;
			ctx.strokeStyle = paper;
			ctx.strokeText(...at);
			ctx.fillStyle = ink;
			ctx.fillText(...at);
		}
		ctx.globalAlpha = 1;
	}

	/** @param {number[]} a @param {number[]} b @param {number} width @param {number} alpha @param {string | CanvasGradient} style */
	function stroke(a, b, width, alpha, style) {
		ctx.globalAlpha = alpha;
		ctx.strokeStyle = style;
		ctx.lineWidth = width;
		ctx.beginPath();
		ctx.moveTo(a[0], a[1]);
		ctx.lineTo(b[0], b[1]);
		ctx.stroke();
	}
	/** @param {number[]} at @param {number} r @param {string} style */
	function ball(at, r, style) {
		ctx.fillStyle = style;
		ctx.beginPath();
		ctx.arc(at[0], at[1], r, 0, 7);
		ctx.fill();
	}

	function frame(/** @type {number} */ now) {
		raf = 0;
		const dt = Math.min(50, now - last);
		last = now;
		if (!grabbed) {
			if (coasting()) {
				yaw += spin * dt;
				spin *= 0.996 ** dt;
			} else if (moving) {
				spin = 0;
				// Ease back to facing south, swaying gently either side of it.
				const turn = Math.round(yaw / (2 * Math.PI)) * 2 * Math.PI;
				const goal = turn + Math.sin((now - swayFrom) / 6500) * SWAY;
				yaw += (goal - yaw) * (1 - 0.9988 ** dt);
			}
		}
		draw(now);
		// Tilt springs back when let go.
		if (!grabbed) tilt += (TILT - tilt) * (still ? 1 : 1 - 0.994 ** dt);
		if (moving || grabbed || Math.abs(tilt - TILT) > 0.002 || now - wave < WAVE_MS || coasting() || (!still && now - born < RISE_MS)) wake();
	}
	const coasting = () => Math.abs(spin) > 0.00002;
	function wake() {
		if (visible && !raf) raf = requestAnimationFrame(frame);
	}

	function resize() {
		w = canvas.clientWidth;
		h = canvas.clientHeight;
		const dpr = Math.min(window.devicePixelRatio || 1, 2);
		canvas.width = Math.round(w * dpr);
		canvas.height = Math.round(h * dpr);
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		wake();
	}

	/** Nearest beam to a point, or -1. @param {number} x @param {number} y */
	function hit(x, y) {
		let best = -1;
		let least = HIT_PX;
		for (const { i, foot, tip } of beams) {
			const dx = tip[0] - foot[0];
			const dy = tip[1] - foot[1];
			const t = clamp(((x - foot[0]) * dx + (y - foot[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1);
			const d = Math.hypot(x - foot[0] - t * dx, y - foot[1] - t * dy);
			if (d < least) {
				least = d;
				best = i;
			}
		}
		return best;
	}

	let downX = 0;
	let lastX = 0;
	let lastY = 0;
	let lastT = 0;
	canvas.addEventListener("pointerdown", (ev) => {
		grabbed = true;
		spin = 0;
		downX = lastX = ev.clientX;
		lastY = ev.clientY;
		lastT = ev.timeStamp;
		canvas.setPointerCapture(ev.pointerId);
		wake();
	});
	canvas.addEventListener("pointermove", (ev) => {
		if (!grabbed) {
			const over = hit(ev.offsetX, ev.offsetY);
			if (over !== hover) wake();
			hover = over;
			canvas.style.cursor = over < 0 ? "" : "pointer";
			return;
		}
		if (Math.abs(ev.clientX - downX) > 6) onGrab();
		const turn = ((ev.clientX - lastX) / Math.max(w, 1)) * 3.4;
		yaw += turn;
		spin = still ? 0 : clamp(turn / Math.max(8, ev.timeStamp - lastT), -0.006, 0.006);
		if (ev.pointerType === "mouse") tilt = clamp(tilt + ((ev.clientY - lastY) / Math.max(h, 1)) * 1.4, 0.4, 1.15);
		lastX = ev.clientX;
		lastY = ev.clientY;
		lastT = ev.timeStamp;
	});
	canvas.addEventListener("pointerup", (ev) => {
		grabbed = false;
		if (ev.timeStamp - lastT > 80) spin = 0;
		if (Math.abs(ev.clientX - downX) <= 6) {
			const i = hit(ev.offsetX, ev.offsetY);
			if (i >= 0) onPick(i);
		}
		wake();
	});
	for (const type of ["pointerleave", "pointercancel"]) {
		canvas.addEventListener(type, () => {
			hover = -1;
			grabbed = false;
			wake();
		});
	}

	readTheme();
	matchMedia("(prefers-color-scheme: light)").addEventListener("change", () => {
		readTheme();
		wake();
	});
	new ResizeObserver(resize).observe(canvas);
	void document.fonts.ready.then(wake);
	new IntersectionObserver(([entry]) => {
		visible = entry.isIntersecting;
		last = performance.now();
		// The beams rise the first time the map is seen, not while it is still below the fold.
		if (visible && !born) born = swayFrom = last;
		wake();
	}).observe(canvas);

	return {
		select(/** @type {number} */ i) {
			selected = i;
			wave = performance.now();
			wake();
		},
		setMoving(/** @type {boolean} */ on) {
			moving = on;
			spin = 0;
			last = performance.now();
			wake();
		},
	};
}
