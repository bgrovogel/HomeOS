import {
	Component,
	computed,
	inject,
	input,
	output,
	signal,
} from "@angular/core";
import { profileOwners } from "../../core/hosting";
import { Avatar } from "../ui/avatar";
import { Dialog } from "../ui/dialog";
import {
	profileChoices,
	readActiveProfile,
	slotForProfile,
	writeActiveProfile,
} from "./display-account";

/** Account block for the profile and appearance of this display. */
@Component({
	imports: [Avatar, Dialog],
	selector: "homeos-account-panel",
	templateUrl: "./account-panel.html",
	styleUrl: "./account-panel.css",
})
export class AccountPanel {
	/** Saved system, light or dark preference. */
	readonly themePreference = input("system");
	/** Resolved light or dark mode currently on screen. */
	readonly themeMode = input("light");
	/** Compact wall and phone presentation. */
	readonly compact = input(false);
	/** Asks the application entry point to change the colour mode. */
	readonly themeChange = output<string>();
	private readonly owners = inject(profileOwners);
	protected readonly switchOpen = signal(false);
	private readonly activeState = signal(this.readActive());
	protected readonly active = this.activeState.asReadonly();
	protected readonly choices = computed(() => profileChoices(this.owners()));
	protected readonly slot = computed(() =>
		slotForProfile(this.active(), this.owners()),
	);
	protected readonly themeLabel = computed(() => {
		const preference = this.themePreference();
		const mode = this.themeMode();
		if (preference === "system")
			return `Soft Violet · System · ${mode === "dark" ? "Dark" : "Light"}`;
		return `Soft Violet · ${mode === "dark" ? "Dark" : "Light"}`;
	});
	protected readonly toggleLabel = computed(() =>
		this.themeMode() === "dark" ? "Switch to light" : "Switch to dark",
	);

	/** Opens the profile switcher. */
	openSwitch() {
		this.switchOpen.set(true);
	}

	/** Closes the profile switcher. */
	closeSwitch() {
		this.switchOpen.set(false);
	}

	/** Selects the profile currently using this display. */
	choose(name: string) {
		this.activeState.set(name);
		try {
			writeActiveProfile(localStorage, name);
		} catch {
			/* The choice still applies until reload when storage is blocked. */
		}
		this.switchOpen.set(false);
	}

	/** Toggles between light and dark for this display. */
	toggleTheme() {
		this.themeChange.emit(this.themeMode() === "dark" ? "light" : "dark");
	}

	/** Person slot for a profile shown in the switcher. */
	slotFor(name: string) {
		return slotForProfile(name, this.owners());
	}

	private readActive() {
		try {
			return readActiveProfile(localStorage, this.owners());
		} catch {
			return profileChoices(this.owners())[0] ?? "Family";
		}
	}
}
