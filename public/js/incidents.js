// @ts-check
/** Incident write-ups load on demand: the home page only ships each summary card.
 * The body is fetched from /incidents/<slug>.html the first time the card opens. */

/** @type {WeakMap<HTMLElement, Promise<void>>} */
const loading = new WeakMap();

/** @param {HTMLDetailsElement} d */
export function loadIncident(d) {
	const body = d.querySelector(".incident-body");
	if (!(body instanceof HTMLElement)) return Promise.resolve();
	const src = body.dataset.incidentSrc;
	if (!src || body.dataset.loaded === "1") return Promise.resolve();
	const pending = loading.get(body);
	if (pending) return pending;
	const job = fetch(src)
		.then((res) => {
			if (!res.ok) throw new Error(String(res.status));
			return res.text();
		})
		.then((html) => {
			const doc = new DOMParser().parseFromString(html, "text/html");
			const frag = doc.querySelector(".incident-body");
			if (!frag) throw new Error("no body");
			body.replaceChildren(...frag.childNodes);
			body.dataset.loaded = "1";
		})
		.catch(() => {
			const p = document.createElement("p");
			const a = document.createElement("a");
			a.href = src;
			a.textContent = "Read the full write-up";
			p.append(a);
			body.replaceChildren(p);
		})
		.finally(() => loading.delete(body));
	loading.set(body, job);
	return job;
}

/** True while printing, when every write-up is open at once. */
let printing = false;

export function setIncidentsPrinting(on) {
	printing = on;
}

export function bindIncidents() {
	const all = [...document.querySelectorAll("details.incident")].filter((d) => d instanceof HTMLDetailsElement);
	for (const d of all) {
		d.addEventListener("toggle", () => {
			if (!d.open) return;
			void loadIncident(d);
			// One write-up at a time: opening one closes the others.
			if (printing) return;
			for (const o of all) if (o !== d && o.open) o.open = false;
		});
		if (d.open) void loadIncident(d);
	}
}

/** Load every write-up, for printing. */
export function loadAllIncidents() {
	return Promise.all([...document.querySelectorAll("details.incident")].filter((d) => d instanceof HTMLDetailsElement).map((d) => loadIncident(/** @type {HTMLDetailsElement} */ (d))));
}
