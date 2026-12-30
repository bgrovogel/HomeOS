import {
	computed,
	DestroyRef,
	effect,
	Injectable,
	inject,
	signal,
} from "@angular/core";
import {
	createThemeController,
	localDateStamp,
	type ResolvedMode,
	type ThemePreference,
} from "./theme-mode";

function browserStorage() {
	return window.localStorage;
}

function applyDocumentMode(mode: ResolvedMode) {
	const root = document.documentElement;
	root.setAttribute("data-theme", mode);
	root.style.colorScheme = mode;
}

/** Owns the display colour-mode preference and keeps the document in sync. */
@Injectable({ providedIn: "root" })
export class ThemeService {
	private readonly controller = createThemeController({
		storage: {
			getItem(key) {
				return browserStorage().getItem(key);
			},
			setItem(key, value) {
				browserStorage().setItem(key, value);
			},
		},
		prefersDark: () =>
			window.matchMedia("(prefers-color-scheme: dark)").matches,
		applyMode: applyDocumentMode,
		today: () => localDateStamp(new Date()),
	});
	private readonly preferenceState = signal<ThemePreference>("system");
	private readonly resolvedState = signal<ResolvedMode>("light");
	private readonly blockedState = signal(false);

	/** Saved system, light or dark preference for this display. */
	readonly preference = this.preferenceState.asReadonly();
	/** Resolved light or dark mode currently applied to the document. */
	readonly resolvedMode = this.resolvedState.asReadonly();
	/** True when browser storage cannot persist the preference. */
	readonly storageBlocked = this.blockedState.asReadonly();

	/** Contrast override and current device preference for this display. */
	readonly contrast = this.displayPreference(
		"contrast",
		"more",
		"(prefers-contrast: more)",
	);
	/** Reduced motion preference shared by the theme and the house renderer. */
	readonly motion = this.displayPreference(
		"motion",
		"reduce",
		"(prefers-reduced-motion: reduce)",
	);

	constructor() {
		effect(() => {
			const root = document.documentElement;
			root.toggleAttribute("data-high-contrast", this.contrast.active());
			root.toggleAttribute("data-reduce-motion", this.motion.active());
		});
		this.controller.start();
		this.sync();
		window
			.matchMedia("(prefers-color-scheme: dark)")
			.addEventListener("change", () => {
				this.controller.refreshFromOs();
				this.sync();
			});
	}

	/** Saves and applies a system, light or dark preference. */
	setPreference(value: string) {
		if (value !== "system" && value !== "light" && value !== "dark") return;
		this.controller.setPreference(value);
		this.sync();
	}

	private displayPreference(name: string, enabled: string, query: string) {
		const key = `homeos.accessibility.${name}.v1`;
		const media = window.matchMedia(query);
		const system = signal(media.matches);
		const refresh = () => system.set(media.matches);
		media.addEventListener("change", refresh);
		inject(DestroyRef).onDestroy(() =>
			media.removeEventListener("change", refresh),
		);

		const selection = signal("system");
		try {
			if (browserStorage().getItem(key) === enabled) selection.set(enabled);
		} catch {
			this.blockedState.set(true);
		}
		return {
			selection: selection.asReadonly(),
			active: computed(() => system() || selection() === enabled),
			set: (value: string) => {
				if (value !== "system" && value !== enabled) return;
				selection.set(value);
				try {
					browserStorage().setItem(key, value);
				} catch {
					this.blockedState.set(true);
				}
			},
		};
	}

	private sync() {
		this.preferenceState.set(this.controller.preference());
		this.resolvedState.set(this.controller.resolvedMode());
		if (this.controller.storageBlocked()) this.blockedState.set(true);
	}
}
