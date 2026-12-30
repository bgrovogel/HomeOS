(() => {
	const root = document.documentElement;
	const contrast = matchMedia("(prefers-contrast: more)").matches;
	const motion = matchMedia("(prefers-reduced-motion: reduce)").matches;
	root.toggleAttribute("data-high-contrast", contrast);
	root.toggleAttribute("data-reduce-motion", motion);
	try {
		const storage = window.localStorage;
		if (storage.getItem("homeos.accessibility.contrast.v1") === "more")
			root.toggleAttribute("data-high-contrast", true);
		if (storage.getItem("homeos.accessibility.motion.v1") === "reduce")
			root.toggleAttribute("data-reduce-motion", true);
		const now = new Date();
		const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
		let preference = "system";
		const appearance = storage.getItem("homeos.appearance.v1");
		if (appearance) {
			try {
				const mode = JSON.parse(appearance)?.mode;
				if (mode === "system" || mode === "light" || mode === "dark")
					preference = mode;
			} catch {
				/* Ignore a corrupt appearance record. */
			}
		} else {
			const legacy = storage.getItem("homeos.preview.theme.v1");
			if (legacy === "light" || legacy === "dark") preference = legacy;
		}
		let cache = null;
		try {
			cache = JSON.parse(storage.getItem("homeos.theme.resolved.v1") ?? "null");
		} catch {
			/* Ignore a corrupt first-paint cache. */
		}
		if (cache?.date !== today || cache?.schemaVersion !== 1) cache = null;
		const prefersDark = matchMedia("(prefers-color-scheme: dark)").matches;
		const mode =
			preference === "light" || preference === "dark"
				? preference
				: prefersDark
					? "dark"
					: "light";
		root.dataset.theme = mode;
		root.style.colorScheme = mode;
		if (cache?.tokens) {
			for (const [key, value] of Object.entries(cache.tokens)) {
				if (
					/^--hos-[a-z0-9-]+$/.test(key) &&
					typeof value === "string" &&
					/^#[0-9a-f]{6}$/.test(value)
				)
					root.style.setProperty(key, value);
			}
		}
	} catch {
		/* Blocked storage must not stop first paint. */
	}
})();
