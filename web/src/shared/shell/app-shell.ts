import {
	Component,
	computed,
	HostListener,
	inject,
	input,
	output,
	signal,
} from "@angular/core";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Icon } from "../ui/icon";
import { AccountPanel } from "./account-panel";
import { layoutForWidth, type ShellLayout } from "./breakpoints";
import {
	desktopGroups,
	iconForRoute,
	phoneMoreItems,
	phoneTabItems,
	type ShellNavItem,
} from "./navigation";
import { SimulatedHome } from "./simulated-home";

/** Direction D application shell with rail, sidebar, tabs and home control. */
@Component({
	imports: [AccountPanel, Button, Dialog, Icon],
	selector: "homeos-app-shell",
	templateUrl: "./app-shell.html",
	styleUrl: "./app-shell.css",
})
export class AppShell {
	/** Destinations in the saved navigation order. */
	readonly navigation = input.required<readonly ShellNavItem[]>();
	/** Current dashboard route id. */
	readonly route = input.required<string>();
	/** Saved system, light or dark preference for this display. */
	readonly themePreference = input("system");
	/** Resolved light or dark mode currently applied to the document. */
	readonly themeMode = input("light");
	/** Asks the application entry point to change the colour mode. */
	readonly themeChange = output<string>();
	protected readonly home = inject(SimulatedHome);
	protected readonly layout = signal<ShellLayout>(
		layoutForWidth(globalThis.innerWidth || 1280),
	);
	protected readonly addOpen = signal(false);
	protected readonly moreOpen = signal(false);
	protected readonly sceneOpen = signal(false);
	protected readonly climateOpen = signal(false);
	protected readonly mediaOpen = signal(false);
	protected readonly securityOpen = signal(false);
	protected readonly accountOpen = signal(false);
	protected readonly tabs = computed(() => phoneTabItems(this.navigation()));
	protected readonly moreItems = computed(() =>
		phoneMoreItems(this.navigation()),
	);
	protected readonly available = computed(
		() => new Set(this.navigation().map((item) => item.id)),
	);
	protected readonly moreIsCurrent = computed(() =>
		this.moreItems().some((item) => item.id === this.route()),
	);
	protected readonly groups = computed(() => desktopGroups(this.navigation()));
	constructor() {
		this.syncLayout();
	}

	/** Recalculates the documented layout when the viewport changes. */
	@HostListener("window:resize")
	syncLayout() {
		this.layout.set(layoutForWidth(globalThis.innerWidth || 1280));
	}

	/** Moves focus to the page content without changing the current route hash. */
	skipToContent(event: Event) {
		event.preventDefault();
		const main = document.getElementById("dashboard-main");
		main?.focus();
		main?.scrollIntoView();
	}

	/** Icon name for a dashboard destination. */
	iconName(id: string) {
		return iconForRoute(id);
	}

	/** Opens the quick-add dialog. */
	openAdd() {
		this.addOpen.set(true);
	}

	/** Closes the quick-add dialog. */
	closeAdd() {
		this.addOpen.set(false);
	}

	/** Opens the phone More dialog. */
	openMore() {
		this.moreOpen.set(true);
	}

	/** Closes the phone More dialog. */
	closeMore() {
		this.moreOpen.set(false);
	}

	/** Opens the scene dialog. */
	openScenes() {
		this.sceneOpen.set(true);
	}

	/** Applies a simulated scene and opens the 3D house. */
	applyScene(scene: "day" | "evening" | "off") {
		this.home.applyScene(scene);
		this.sceneOpen.set(false);
		location.hash = "house";
	}

	/** Opens the climate dialog. */
	openClimate() {
		this.climateOpen.set(true);
	}

	/** Nudges the simulated climate target. */
	nudgeClimate(delta: number) {
		this.home.adjustTemperature(delta);
	}

	/** Opens the media dialog. */
	openMedia() {
		this.mediaOpen.set(true);
	}

	/** Toggles simulated media playback. */
	toggleMedia() {
		this.home.toggleMedia();
	}

	/** Opens the security dialog. */
	openSecurity() {
		this.securityOpen.set(true);
	}

	/** Toggles the simulated alarm. */
	toggleArmed() {
		this.home.toggleArmed();
	}

	/** Closes the scene dialog. */
	closeScenes() {
		this.sceneOpen.set(false);
	}

	/** Closes the climate dialog. */
	closeClimate() {
		this.climateOpen.set(false);
	}

	/** Closes the media dialog. */
	closeMedia() {
		this.mediaOpen.set(false);
	}

	/** Closes the security dialog. */
	closeSecurity() {
		this.securityOpen.set(false);
	}

	/** Opens the phone display-account dialog. */
	openAccount() {
		this.accountOpen.set(true);
	}

	/** Opens the display account from the phone More dialog. */
	openAccountFromMore() {
		this.moreOpen.set(false);
		this.accountOpen.set(true);
	}

	/** Closes the phone display-account dialog. */
	closeAccount() {
		this.accountOpen.set(false);
	}

	/** Forwards a colour-mode change from the account panel. */
	changeTheme(value: string) {
		this.themeChange.emit(value);
	}
}
