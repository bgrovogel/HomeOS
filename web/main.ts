import { Component, computed, inject, signal } from "@angular/core";
import { bootstrapApplication } from "@angular/platform-browser";
import { routes } from "./dashboard-routes";
import { hosting, readHosting } from "./src/core/hosting";
import { Agenda } from "./src/features/calendar/agenda";
import { formatDay, parseRange } from "./src/features/calendar/contract";

type Panel = "Import preview" | "Calendar";
type PanelWidth = "full" | "compact";
const scaleOptions = ["90", "100", "110", "125"];
const spacingOptions = ["compact", "comfortable", "spacious"];

const panelRoutes: Record<Panel, string> = {
	"Import preview": "import",
	Calendar: "calendar",
};

@Component({
	imports: [Agenda],
	selector: "homeos-preview",
	host: { "(window:hashchange)": "updateRoute()" },
	template: `
 <main [attr.data-theme]="theme()" [style.zoom]="scale() + '%'" [attr.data-spacing]="spacing()">

 <header>
 <strong>HOMEOS</strong>
 <nav aria-label="Dashboard">
 @for(item of navigation; track item.id){
 <a [attr.href]="'#' + item.id" [attr.aria-current]="route() === item.id ? 'page' : null">{{item.label}}</a>
 }
 </nav>
 @if(host?.calendar && (route() === 'overview' || route() === 'settings')){
 <div role="group" aria-label="Panel order">
 @for(name of choices; track name){
 <button type="button" [attr.aria-pressed]="panels()[0] === name" (click)="placeFirst(name)">{{name}} first</button>
 }
 </div>
 }
 </header>
 @if(route() === 'settings'){<h1>Settings</h1>}
 <details class="display-settings" [hidden]="route() !== 'overview' && route() !== 'settings'">
 <summary>Display settings</summary>
 <div>
 <label for="display-theme">Theme</label>
 <select id="display-theme" #themeOption [value]="theme()" (change)="setTheme(themeOption.value)">
 <option value="dark">Dark</option>
 <option value="light">Light</option>
 </select>
 </div>
 <div>
 <label for="display-scale">Display scale</label>
 <select id="display-scale" #scaleOption (change)="setScale(scaleOption.value)">
 @for(value of scales; track value){<option [value]="value" [selected]="scale() === value">{{value}}%</option>}
 </select>
 </div>
 <div>
 <label for="panel-spacing">Panel spacing</label>
 <select id="panel-spacing" #spacingOption (change)="setSpacing(spacingOption.value)">
 @for(value of spacings; track value){<option [value]="value" [selected]="spacing() === value">{{value}}</option>}
 </select>
 </div>
 @for(panel of panels(); track panel){
 <div>
 <label [attr.for]="'display-width-' + $index">{{panel}} width</label>
 <select [id]="'display-width-' + $index" #widthOption [value]="widths()[panel]" (change)="setWidth(panel, widthOption.value)">
 <option value="full">Full</option>
 <option value="compact">Compact</option>
 </select>
 </div>
 <label class="panel-visibility">
 <input #visibilityOption type="checkbox" [checked]="visible()[panel]" (change)="setVisible(panel, visibilityOption.checked)" />
 Show {{panel}} on Overview
 </label>
 }
 <button type="button" (click)="resetLayout()">Reset layout</button>
 </details>
 @if(route() === 'overview' && overviewIsEmpty()){
 <p>No panels on Overview. Show a panel in Display settings.</p>
 }
 @if(temporary()){<p>Display settings apply until reload. Browser storage is unavailable.</p>}
 @for(panel of panels(); track panel){
 <article [hidden]="!showsPanel(panel)" [attr.aria-label]="panel" [class.compact]="widths()[panel] === 'compact'">
 @if(panel === 'Calendar'){<homeos-calendar [primaryHeading]="route() === 'calendar'"/>}
 @else{
 <h1>Import preview</h1>
 <p>See the 7 days before and 92 days after a date. This preview does not connect to your calendar.</p>
 <form (submit)="$event.preventDefault(); preview(day.value)">
 <label>Reference date<input #day required type="date" [disabled]="busy()" /></label>
 <button type="submit" [disabled]="busy()">Preview dates</button>
 </form>
 <output aria-live="polite">{{ message() }}</output>
 @if(host){
 <p>{{host.profile}} mode</p>
 @if(!host.calendar){<p>Calendar storage is unavailable in this stateless deployment.</p>}
 }@else{<p role="alert">Could not verify hosting settings. Reload to retry.</p>}
 }
 </article>
 }
 </main>`,
})
class CalendarPreview {
	protected readonly host = inject(hosting);
	protected readonly navigation = routes.filter(
		(item) => item.id !== "calendar" || this.host?.calendar,
	);
	protected readonly route = signal(this.currentRoute());

	private currentRoute() {
		return (
			this.navigation.find((item) => item.id === location.hash.slice(1))?.id ??
			"overview"
		);
	}

	protected updateRoute() {
		this.route.set(this.currentRoute());
	}
	protected readonly choices = ["Import preview", "Calendar"] as const;
	protected readonly temporary = signal(false);
	protected readonly panels = signal(this.initialOrder());
	protected readonly theme = signal(
		this.readSetting("theme") === "light" ? "light" : "dark",
	);
	protected readonly widths = signal<Record<Panel, PanelWidth>>({
		"Import preview": this.readWidth("Import preview"),
		Calendar: this.readWidth("Calendar"),
	});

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
		"Import preview": this.readSetting("visible.Import preview") !== "false",
		Calendar: this.readSetting("visible.Calendar") !== "false",
	});
	protected readonly overviewIsEmpty = computed(
		() => !this.panels().some((panel) => this.visible()[panel]),
	);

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
		this.saveSetting("firstPanel", "Import preview");
		this.setScale("100");
		this.setSpacing("comfortable");
		for (const panel of this.choices) {
			this.setWidth(panel, "full");
			this.setVisible(panel, true);
		}
	}

	private readSetting(key: string): string | null {
		try {
			return localStorage.getItem(`homeos.preview.${key}.v1`);
		} catch {
			this.temporary.set(true);
			return null;
		}
	}

	private saveSetting(key: string, value: string) {
		try {
			localStorage.setItem(`homeos.preview.${key}.v1`, value);
		} catch {
			this.temporary.set(true);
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

	protected setTheme(value: string) {
		if (value !== "dark" && value !== "light") return;
		this.theme.set(value);
		this.saveSetting("theme", value);
	}

	private initialOrder(): Panel[] {
		if (!this.host?.calendar) return ["Import preview"];
		return this.readSetting("firstPanel") === "Calendar"
			? [...this.choices].reverse()
			: [...this.choices];
	}

	protected placeFirst(name: Panel) {
		if (this.panels()[0] === name) return;
		this.panels.update((order) => [...order].reverse());
		this.saveSetting("firstPanel", name);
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
readHosting().then((value) =>
	bootstrapApplication(CalendarPreview, {
		providers: [{ provide: hosting, useValue: value }],
	}),
);
