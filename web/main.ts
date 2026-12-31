import {
	afterNextRender,
	ChangeDetectorRef,
	Component,
	computed,
	DestroyRef,
	effect,
	Injector,
	inject,
	signal,
	viewChild,
} from "@angular/core";
import {
	bootstrapApplication,
	createApplication,
	Title,
} from "@angular/platform-browser";
import { hosting, profileOwners, readHosting } from "./src/core/hosting";
import { whileVisible } from "./src/core/live";
import { ThemeService } from "./src/core/theme/theme.service";
import { DevicesWithAccess } from "./src/features/access/devices-with-access";
import { Pairing } from "./src/features/access/pairing";
import { Assistant } from "./src/features/assistant/assistant";
import { Agenda } from "./src/features/calendar/agenda";
import { ImportPreview } from "./src/features/calendar/import-preview";
import { SetupCalendars } from "./src/features/calendar/setup-calendars";
import { CameraPilotPairing } from "./src/features/cameras/camera-pilot-pairing";
import type { CameraShortcut } from "./src/features/cameras/camera-shortcut";
import { CameraWall } from "./src/features/cameras/camera-wall";
import { CameraWidget } from "./src/features/cameras/camera-widget";
import { LocalCameraWall } from "./src/features/cameras/local-camera-wall";
import { Chores } from "./src/features/chores/chores";
import { DeviceSummary } from "./src/features/devices/device-summary";
import { Devices } from "./src/features/devices/devices";
import { HomeAssistant } from "./src/features/devices/home-assistant";
import { Groceries } from "./src/features/groceries/groceries";
import { House } from "./src/features/house/house";
import { Meals } from "./src/features/meals/meals";
import { DashboardPicker } from "./src/features/overview/dashboard-picker";
import {
	dashboardPanels,
	type Panel,
	panelName,
	scaleOptions,
	spacingOptions,
} from "./src/features/overview/dashboards";
import { DisplayLayouts } from "./src/features/overview/display-layouts";
import { LayoutLock } from "./src/features/overview/layout-lock";
import { OverviewCard } from "./src/features/overview/overview-card";
import { PanelAppearance } from "./src/features/overview/panel-appearance";
import { PanelOrder } from "./src/features/overview/panel-order";
import {
	type PanelStyle,
	panelStyle,
	styleTokens,
} from "./src/features/overview/panel-style";
import { Profiles } from "./src/features/profiles/profiles";
import { Rewards } from "./src/features/rewards/rewards";
import { AppShell } from "./src/shared/shell/app-shell";
import { routes } from "./src/shared/shell/dashboard-routes";
import { Button } from "./src/shared/ui/button";
import { Field } from "./src/shared/ui/field";
import { Icon } from "./src/shared/ui/icon";
import { StatusMessage } from "./src/shared/ui/status-message";

const sectionNames = {
	calendar: "Connect a calendar",
	"home-assistant": "Connect Home Assistant",
	access: "Devices with access",
} as const;

type DashboardRoute = (typeof routes)[number];

const panelRoutes: Partial<Record<Panel, string>> = {
	"Import preview": "import",
	Calendar: "calendar",
};

@Component({
	imports: [
		Agenda,
		Assistant,
		Chores,
		Profiles,
		Rewards,
		OverviewCard,
		PanelOrder,
		PanelAppearance,
		DashboardPicker,
		ImportPreview,
		Icon,
		Groceries,
		Meals,
		House,
		Devices,
		CameraWall,
		LocalCameraWall,
		CameraWidget,
		CameraPilotPairing,
		DeviceSummary,
		HomeAssistant,
		SetupCalendars,
		DevicesWithAccess,
		Button,
		Field,
		StatusMessage,
		AppShell,
	],
	selector: "homeos-preview",
	host: {
		"(document:pointerdown)": "layoutLock.activity()",
		"(document:keydown)": "layoutLock.activity()",
		"(document:input)": "layoutLock.activity()",
		"(window:pagehide)": "layoutLock.lock()",
		"(document:visibilitychange)": "layoutLock.lock()",
		"(window:storage)": "syncLock($event)",
		"(window:hashchange)": "updateRoute()",
		"(click)": "followCurrentLink($event)",
		"(window:offline)": "offline.set(true)",
		"(window:online)": "offline.set(false)",
	},
	templateUrl: "./dashboard.html",
})
class CalendarPreview {
	private readonly view = inject(ChangeDetectorRef);
	protected readonly offline = signal(!navigator.onLine);

	protected retryHosting() {
		window.location.reload();
	}
	protected readonly host = inject(hosting);
	protected readonly themes = inject(ThemeService);
	private readonly layoutTemporary = signal(false);
	protected readonly temporary = computed(
		() => this.layoutTemporary() || this.themes.storageBlocked(),
	);
	protected readonly calendarVersion = signal(0);
	protected readonly refreshCalendar = (version: number) => version + 1;
	protected readonly pairs =
		this.host?.profile === "Local" || this.host?.profile === "Hybrid";

	constructor() {
		const title = inject(Title);
		effect(() => title.setTitle(`${this.pageName()} · HomeOS`));
		// A screen removed from another device goes back to pairing.
		if (this.pairs)
			whileVisible(async () => {
				if ((await readHosting()) === "unpaired") location.reload();
			});
	}

	private readonly localCameras =
		this.host?.profile === "Local" && this.host.cameraPilot;
	protected readonly availableRoutes = routes.filter((item) => {
		if (item.id === "cameras")
			return this.host?.profile === "Development" || this.localCameras;
		return (
			(item.id !== "calendar" &&
				item.id !== "profiles" &&
				item.id !== "chores" &&
				item.id !== "rewards" &&
				item.id !== "groceries" &&
				item.id !== "meals" &&
				item.id !== "devices") ||
			this.host?.calendar
		);
	});
	protected readonly destinations = this.availableRoutes.filter(
		(item) => item.id !== "overview",
	);
	protected readonly navigation = signal(this.initialNavigation());

	private initialNavigation() {
		const defaultOrder = this.availableRoutes.map((item) => item.id);
		const saved = this.readSetting("navigation")?.split(",") ?? [];
		return Array.from(new Set([...saved, ...defaultOrder])).flatMap((id) =>
			this.availableRoutes.filter((item) => item.id === id),
		);
	}

	private saveNavigation(items: DashboardRoute[]) {
		this.navigation.set(items);
		this.saveSetting("navigation", items.map((item) => item.id).join(","));
	}

	protected navigationPosition(id: DashboardRoute["id"]) {
		return this.navigation().findIndex((item) => item.id === id) + 1;
	}

	protected setNavigationPosition(id: DashboardRoute["id"], value: string) {
		const index = this.navigationPosition(id) - 1;
		const position = Number(value) - 1;
		const items = [...this.navigation()];
		const item = items[index];
		if (
			!item ||
			!Number.isInteger(position) ||
			position < 0 ||
			position >= items.length ||
			index === position
		)
			return;
		items.splice(index, 1);
		items.splice(position, 0, item);
		this.saveNavigation(items);
	}

	protected resetNavigation() {
		this.saveNavigation([...this.availableRoutes]);
	}

	private readonly fragment = signal(location.hash.slice(1));
	protected readonly route = computed(() => {
		const [page] = this.fragment().split("/");
		return this.navigation().find((item) => item.id === page)?.id ?? "overview";
	});
	protected readonly settingsSection = computed(() => {
		const [, section] = this.fragment().split("/");
		return section === "calendar" ||
			section === "home-assistant" ||
			(section === "access" && this.pairs)
			? section
			: "connections";
	});

	private readonly injector = inject(Injector);
	protected readonly sectionTitle = computed(() => {
		const section = this.settingsSection();
		return this.route() === "settings" &&
			this.host?.calendar &&
			section !== "connections"
			? sectionNames[section]
			: null;
	});
	protected readonly pageName = computed(() => {
		if (this.sectionTitle()) return `${this.sectionTitle()} · Settings`;
		return (
			this.navigation().find((item) => item.id === this.route())?.label ??
			"Overview"
		);
	});

	protected readonly selectedCamera = signal<CameraShortcut | undefined>(
		undefined,
	);

	protected updateRoute() {
		// Use each dialog's own Escape handler so it can clean up or refuse to close.
		for (const modal of document.querySelectorAll<HTMLDialogElement>(
			"dialog[open]",
		)) {
			if (typeof modal.requestClose === "function") modal.requestClose();
			else if (modal.dispatchEvent(new Event("cancel", { cancelable: true })))
				modal.close();
		}
		this.fragment.set(location.hash.slice(1));
		if (this.route() !== "cameras") this.selectedCamera.set(undefined);
		// Focus the page while the catalog loads. Only an available tile takes focus later.
		afterNextRender(
			() => {
				if (document.querySelector("dialog[open]")) return;
				document
					.getElementById("dashboard-main")
					?.focus({ preventScroll: true });
				window.scrollTo({ top: 0, behavior: "instant" });
			},
			{ injector: this.injector },
		);
	}

	protected followCurrentLink(event: MouseEvent) {
		// A link to the current page inside a modal fires no hashchange.
		if (
			event.defaultPrevented ||
			event.button ||
			event.metaKey ||
			event.ctrlKey ||
			event.shiftKey ||
			event.altKey
		)
			return;
		const link =
			event.target instanceof Element
				? event.target.closest<HTMLAnchorElement>("dialog[open] a[href^='#']")
				: null;
		if (link?.hash === location.hash) this.updateRoute();
	}
	protected readonly choices = dashboardPanels.filter((panel) =>
		this.host?.calendar
			? panel !== "Cameras" || this.localCameras
			: panel === "Import preview",
	);
	protected readonly appearance = viewChild(PanelAppearance);
	protected readonly layoutLock = new LayoutLock(
		(value) => this.saveSetting("layoutLock", value),
		this.host?.calendar ? this.readSetting("layoutLock") : null,
	);
	protected syncLock(event: StorageEvent) {
		if (event.key === "homeos.preview.layoutLock.v1" || event.key === null)
			this.layoutLock.restore(this.readSetting("layoutLock"));
	}
	protected readonly displayLayouts = new DisplayLayouts(
		(key) => (this.host?.calendar ? this.readSetting(key) : null),
		(key, value) => this.saveSetting(key, value),
		{
			Calendar: [
				this.host?.profile === "Development"
					? "homeos.preview.calendar.v1"
					: "homeos.local.calendar.v1",
			],
			Cameras: ["homeos.cameraPilot.pins", "homeos.cameraPilot.openMode"],
		},
		inject(DestroyRef),
	);
	protected get library() {
		return this.displayLayouts.current();
	}
	protected readonly instances = computed(() => {
		const board = this.library.active();
		return board.tiles
			.filter((tile) => this.choices.includes(tile.type))
			.map((tile) => ({
				...tile,
				visible: this.host?.calendar ? tile.visible : true,
				name: panelName(tile),
				identity: `${this.displayLayouts.scope()}:${board.id}:${panelName(tile)}`,
				suffix: tile.copy ? `-copy-${tile.copy}` : "",
				preferences: this.library.preferences(tile),
			}));
	});
	protected readonly articles = computed(() =>
		this.instances().filter(
			(tile) => !tile.copy || this.route() === "overview",
		),
	);
	protected readonly panels = computed(() =>
		this.instances().map((tile) => tile.name),
	);
	protected readonly styles = computed(
		() =>
			Object.fromEntries(
				this.instances().map((tile) => [tile.name, tile.style]),
			) as Record<string, PanelStyle>,
	);
	protected readonly visible = computed(() =>
		Object.fromEntries(
			this.instances().map((tile) => [tile.name, tile.visible]),
		),
	);
	protected readonly hiddenPanels = computed(() =>
		this.panels().filter((panel) => !this.visible()[panel]),
	);
	protected readonly selectedPanel = signal<string | null>(null);
	protected readonly selectedWidget = computed(
		() =>
			this.instances().find((tile) => tile.name === this.selectedPanel()) ??
			this.instances().find((tile) => tile.visible) ??
			this.instances()[0],
	);

	protected readonly shortcuts = computed(() => {
		const styles = this.styles();
		return Object.fromEntries(
			this.panels().map((panel) => [
				panel,
				this.destinations.find((item) => item.id === styles[panel]?.shortcut),
			]),
		);
	});
	protected readonly widgetTokens = computed(() => {
		const styles = this.styles();
		return Object.fromEntries(
			this.panels().map((panel) => [
				panel,
				styleTokens(styles[panel] ?? panelStyle(null)),
			]),
		);
	});

	protected setStyle(panel: string, style: PanelStyle, typing?: symbol) {
		this.library.update(panel, { style }, typing);
		this.view.detectChanges();
	}

	protected readonly scales = scaleOptions;
	protected readonly spacings = spacingOptions;
	protected readonly scale = signal(
		this.readOption("scale", scaleOptions, "100"),
	);
	protected readonly spacing = computed(() => this.library.active().spacing);

	private readOption(key: string, options: string[], fallback: string) {
		const value = this.readSetting(key);
		return value !== null && options.includes(value) ? value : fallback;
	}

	protected setScale(value: string) {
		if (!scaleOptions.includes(value)) return;
		this.scale.set(value);
		this.saveSetting("scale", value);
	}

	protected setWidth(name: string, value: string) {
		if (value === "full" || value === "compact")
			this.library.update(name, { width: value });
	}
	protected setHeight(name: string, value: string) {
		if (value === "auto" || value === "short" || value === "tall")
			this.library.update(name, { height: value });
	}
	protected showAllPanels() {
		this.library.revealAll(this.hiddenPanels());
	}

	protected undoLayout() {
		const scale = this.library.undo();
		if (scale && this.scale() === "100" && this.readSetting("scale") === "100")
			this.setScale(scale);
		if (!this.panels().includes(this.selectedPanel() ?? ""))
			this.selectedPanel.set(null);
		this.view.detectChanges();
	}
	protected duplicateWidget(name: string) {
		const copy = this.library.duplicate(name);
		if (copy) this.selectedPanel.set(copy);
		this.view.detectChanges();
	}
	protected removeWidget(name: string) {
		this.library.discard(name);
		this.selectedPanel.set(null);
		this.view.detectChanges();
	}

	protected cardKind(panel: Panel) {
		if (panel === "Chores today") return "chores" as const;
		if (panel === "Reward points") return "points" as const;
		if (panel === "Groceries left") return "groceries" as const;
		if (panel === "Tonight's dinner") return "dinner" as const;
		return null;
	}

	protected deviceKind(panel: Panel) {
		if (panel === "Device states") return "states" as const;
		if (panel === "Device favorites") return "favorites" as const;
		if (panel === "House & weather") return "weather" as const;
		return null;
	}

	protected showsPanel(panel: Panel, visible: boolean) {
		return this.route() === "overview"
			? visible
			: this.route() === panelRoutes[panel];
	}

	protected resetLayout() {
		this.library.reset(this.scale());
		this.selectedPanel.set(null);
		this.setScale("100");
		this.view.detectChanges();
	}

	private readSetting(key: string): string | null {
		try {
			return localStorage.getItem(`homeos.preview.${key}.v1`);
		} catch {
			this.layoutTemporary.set(true);
			return null;
		}
	}

	private saveSetting(key: string, value: string) {
		try {
			localStorage.setItem(`homeos.preview.${key}.v1`, value);
			return true;
		} catch {
			this.layoutTemporary.set(true);
			return false;
		}
	}
}
readHosting().then(async (value) => {
	if (value === "unpaired") {
		const app = await createApplication();
		// Applies the saved theme, which the dashboard shell would otherwise do.
		app.injector.get(ThemeService);
		app.bootstrap(Pairing, "homeos-preview");
		return;
	}
	await bootstrapApplication(CalendarPreview, {
		providers: [
			{ provide: hosting, useValue: value },
			{ provide: profileOwners, useValue: signal(value?.owners ?? []) },
		],
	});
});
