import {
	afterNextRender,
	ChangeDetectorRef,
	Component,
	computed,
	effect,
	Injector,
	inject,
	signal,
} from "@angular/core";
import {
	bootstrapApplication,
	createApplication,
	Title,
} from "@angular/platform-browser";
import { routes } from "./dashboard-routes";
import { hosting, profileOwners, readHosting } from "./src/core/hosting";
import { whileVisible } from "./src/core/live";
import { ThemeService } from "./src/core/theme/theme.service";
import { DevicesWithAccess } from "./src/features/access/devices-with-access";
import { Pairing } from "./src/features/access/pairing";
import { Assistant } from "./src/features/assistant/assistant";
import { Agenda } from "./src/features/calendar/agenda";
import { formatDay, parseRange } from "./src/features/calendar/contract";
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
import { OverviewCard } from "./src/features/overview/overview-card";
import { PanelAppearance } from "./src/features/overview/panel-appearance";
import { PanelOrder } from "./src/features/overview/panel-order";
import {
	type PanelStyle,
	readPanelStyle,
	styleTokens,
} from "./src/features/overview/panel-style";
import { Profiles } from "./src/features/profiles/profiles";
import { Rewards } from "./src/features/rewards/rewards";
import { AppShell } from "./src/shared/shell/app-shell";
import { Button } from "./src/shared/ui/button";
import { Field } from "./src/shared/ui/field";
import { Icon } from "./src/shared/ui/icon";
import { StatusMessage } from "./src/shared/ui/status-message";

const sectionNames = {
	calendar: "Connect a calendar",
	"home-assistant": "Connect Home Assistant",
	access: "Devices with access",
} as const;

const dashboardPanels = [
	"Import preview",
	"Calendar",
	"Chores today",
	"Reward points",
	"Groceries left",
	"Tonight's dinner",
	"Device states",
	"Device favorites",
	"House & weather",
	"Cameras",
] as const;
type Panel = (typeof dashboardPanels)[number];
type PanelWidth = "full" | "compact";
type PanelHeight = "auto" | "short" | "tall";
type DashboardRoute = (typeof routes)[number];
const scaleOptions = ["90", "100", "110", "125"];
const spacingOptions = ["compact", "comfortable", "spacious"];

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
	protected readonly choices = dashboardPanels.filter(
		(panel) => panel !== "Cameras" || this.localCameras,
	);
	protected readonly panels = signal(this.initialOrder());
	protected readonly widths = signal<Record<Panel, PanelWidth>>({
		"Import preview": this.readWidth("Import preview"),
		Calendar: this.readWidth("Calendar"),
		"Chores today": this.readWidth("Chores today"),
		"Reward points": this.readWidth("Reward points"),
		"Groceries left": this.readWidth("Groceries left"),
		"Tonight's dinner": this.readWidth("Tonight's dinner"),
		"Device states": this.readWidth("Device states"),
		"Device favorites": this.readWidth("Device favorites"),
		"House & weather": this.readWidth("House & weather"),
		Cameras: this.readWidth("Cameras"),
	});

	protected readonly heights = signal<Partial<Record<Panel, PanelHeight>>>(
		Object.fromEntries(
			this.choices.map((panel) => [panel, this.readHeight(panel)]),
		),
	);

	protected readonly styles = signal<Partial<Record<Panel, PanelStyle>>>(
		Object.fromEntries(
			this.choices.map((panel) => [
				panel,
				readPanelStyle(this.readSetting(`style.${panel}`)),
			]),
		),
	);
	protected readonly shortcuts = computed(() => {
		const styles = this.styles();
		return Object.fromEntries(
			this.choices.map((panel) => [
				panel,
				this.destinations.find((item) => item.id === styles[panel]?.shortcut),
			]),
		);
	});
	protected readonly widgetTokens = computed(() => {
		const styles = this.styles();
		return Object.fromEntries(
			this.choices.map((panel) => [
				panel,
				styles[panel] ? styleTokens(styles[panel]) : null,
			]),
		);
	});

	protected setStyle(panel: Panel, style: PanelStyle) {
		this.storeStyle(panel, style);
		// Refresh the editor before the next rapid selection reads this widget.
		this.view.detectChanges();
	}

	private storeStyle(panel: Panel, style: PanelStyle) {
		this.styles.update((previous) => ({ ...previous, [panel]: style }));
		this.saveSetting(`style.${panel}`, JSON.stringify(style));
	}

	protected readonly scales = scaleOptions;
	protected readonly spacings = spacingOptions;
	protected readonly scale = signal(
		this.readOption("scale", scaleOptions, "100"),
	);
	protected readonly spacing = signal(
		this.readOption("spacing", spacingOptions, "comfortable"),
	);

	private readOption(key: string, options: string[], fallback: string) {
		const value = this.readSetting(key);
		return value !== null && options.includes(value) ? value : fallback;
	}

	protected setScale(value: string) {
		if (!scaleOptions.includes(value)) return;
		this.scale.set(value);
		this.saveSetting("scale", value);
	}

	protected setSpacing(value: string) {
		if (!spacingOptions.includes(value)) return;
		this.spacing.set(value);
		this.saveSetting("spacing", value);
	}

	protected readonly visible = signal<Record<Panel, boolean>>({
		"Import preview":
			(this.readSetting("visible.Import preview") ??
				String(this.defaultPanelVisibility("Import preview"))) === "true",
		Calendar: this.readSetting("visible.Calendar") !== "false",
		"Chores today": this.readSetting("visible.Chores today") !== "false",
		"Reward points": this.readSetting("visible.Reward points") !== "false",
		"Groceries left": this.readSetting("visible.Groceries left") !== "false",
		"Tonight's dinner":
			this.readSetting("visible.Tonight's dinner") !== "false",
		"Device states": this.readSetting("visible.Device states") !== "false",
		"Device favorites":
			this.readSetting("visible.Device favorites") !== "false",
		"House & weather": this.readSetting("visible.House & weather") !== "false",
		Cameras: this.readSetting("visible.Cameras") !== "false",
	});
	protected readonly hiddenPanels = computed(() =>
		this.panels().filter((panel) => !this.visible()[panel]),
	);

	protected showAllPanels() {
		for (const panel of this.hiddenPanels()) {
			this.setVisible(panel, true);
		}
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

	protected showsPanel(panel: Panel) {
		return this.route() === "overview"
			? this.visible()[panel]
			: this.route() === panelRoutes[panel];
	}

	protected setVisible(panel: Panel, visible: boolean) {
		this.visible.update((previous) => ({ ...previous, [panel]: visible }));
		this.saveSetting(`visible.${panel}`, String(visible));
	}

	protected resetLayout() {
		this.panels.set(
			this.host?.calendar ? [...this.choices] : ["Import preview"],
		);
		this.saveSetting("panelOrder", this.panels().join(","));
		this.setScale("100");
		this.setSpacing("comfortable");
		for (const panel of this.choices) {
			this.setWidth(panel, "full");
			this.setHeight(panel, "auto");
			this.storeStyle(panel, readPanelStyle(null));
			this.setVisible(panel, this.defaultPanelVisibility(panel));
		}
		this.view.detectChanges();
	}

	private defaultPanelVisibility(panel: Panel) {
		return panel !== "Import preview" || !this.host?.calendar;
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
		} catch {
			this.layoutTemporary.set(true);
		}
	}

	private readWidth(panel: Panel): PanelWidth {
		return this.readSetting(`width.${panel}`) === "compact"
			? "compact"
			: "full";
	}

	protected setWidth(panel: Panel, value: string) {
		if (value !== "compact" && value !== "full") return;
		this.widths.update((widths) => ({ ...widths, [panel]: value }));
		this.saveSetting(`width.${panel}`, value);
	}

	private readHeight(panel: Panel): PanelHeight {
		const height = this.readSetting(`height.${panel}`);
		return height === "short" || height === "tall" ? height : "auto";
	}

	protected setHeight(panel: Panel, value: string) {
		if (value !== "short" && value !== "tall" && value !== "auto") return;
		this.heights.update((heights) => ({ ...heights, [panel]: value }));
		this.saveSetting(`height.${panel}`, value);
	}

	private initialOrder(): Panel[] {
		if (!this.host?.calendar) return ["Import preview"];
		const order = this.readSetting("panelOrder")?.split(",") ?? [
			this.readSetting("firstPanel"),
		];
		const requested = new Set([...order, ...this.choices]);
		return [...requested].flatMap((name) =>
			this.choices.filter((choice) => choice === name),
		);
	}

	protected movePanel(panel: Panel, position: number) {
		const order = this.panels();
		const index = order.indexOf(panel);
		if (
			index < 0 ||
			!Number.isInteger(position) ||
			position < 1 ||
			position > order.length ||
			index === position - 1
		)
			return;
		const next = order.filter((item) => item !== panel);
		next.splice(position - 1, 0, panel);
		this.panels.set(next);
		this.saveSetting("panelOrder", next.join(","));
	}
	protected readonly message = signal("Choose a date to see the import range.");
	protected readonly busy = signal(false);
	protected async preview(day: string) {
		if (this.busy() || !day) return;
		this.busy.set(true);
		this.message.set("Checking dates…");
		try {
			const response = await fetch(
				`/api/v1/calendar/window?${new URLSearchParams({ day })}`,
				{ signal: AbortSignal.timeout(5000) },
			);
			if (!response.ok) throw new Error();
			const data = parseRange(await response.json());
			this.message.set(`${formatDay(data.start)} – ${formatDay(data.end)}`);
		} catch {
			this.message.set(
				"Could not load the preview. Check the date and try again.",
			);
		} finally {
			this.busy.set(false);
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
