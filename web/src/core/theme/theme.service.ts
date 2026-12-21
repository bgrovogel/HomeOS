import { Injectable, signal } from "@angular/core";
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

	constructor() {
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

	private sync() {
		this.preferenceState.set(this.controller.preference());
		this.resolvedState.set(this.controller.resolvedMode());
		this.blockedState.set(this.controller.storageBlocked());
	}
}
