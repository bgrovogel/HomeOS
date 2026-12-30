import {
	ChangeDetectorRef,
	Component,
	computed,
	inject,
	input,
	output,
	signal,
} from "@angular/core";
import { Button } from "../../shared/ui/button";
import { Field } from "../../shared/ui/field";
import { Icon } from "../../shared/ui/icon";
import {
	iconChoices,
	type PanelStyle,
	panelStyle,
	styleOptions,
	styleTokens,
} from "./panel-style";

/** Display-local editor for one Overview widget with an immediate style sample. */
@Component({
	selector: "homeos-panel-appearance",
	imports: [Button, Field, Icon],
	templateUrl: "./panel-appearance.html",
	styleUrl: "./panel-appearance.css",
})
export class PanelAppearance<T extends string> {
	/** Available widget names on this host. */
	readonly panels = input.required<readonly T[]>();
	/** Which widgets appear on Overview. */
	readonly visible = input.required<Record<T, boolean>>();
	/** Current widget preferences. */
	readonly styles = input.required<Partial<Record<T, PanelStyle>>>();
	/** One validated style update, without affecting layout. */
	readonly changed = output<{ panel: T; style: PanelStyle }>();

	/** Internal destinations this host makes available to widgets. */
	readonly destinations =
		input.required<readonly { id: string; label: string }[]>();
	private readonly view = inject(ChangeDetectorRef);
	protected readonly icons = iconChoices;
	protected readonly destination = computed(() =>
		this.destinations().find(
			(item) => item.id === this.currentStyle()?.shortcut,
		),
	);
	protected readonly options = styleOptions.map((option) => ({
		...option,
		entries: Object.entries(option.choices),
	}));
	protected readonly selected = signal<T | null>(null);
	protected readonly current = computed(
		() =>
			this.selected() ??
			this.panels().find((panel) => this.visible()[panel]) ??
			this.panels()[0],
	);
	protected readonly currentStyle = computed(() => {
		const panel = this.current();
		return panel ? this.styles()[panel] : undefined;
	});
	protected readonly tokens = styleTokens;
	protected readonly actionHint = computed(() => {
		switch (this.current()) {
			case "Calendar":
				return "New event";
			case "Cameras":
				return "All cameras";
			case "Import preview":
				return "Date preview form";
			default:
				return "Open the full page";
		}
	});

	protected choose(value: string) {
		const panel = this.panels().find((name) => name === value);
		if (panel) {
			this.selected.set(panel);
			this.view.detectChanges();
		}
	}

	protected change(panel: T, key: keyof PanelStyle, value: string) {
		this.changed.emit({
			panel,
			style: panelStyle({ ...this.styles()[panel], [key]: value }),
		});
	}

	protected reset(panel: T) {
		this.changed.emit({ panel, style: panelStyle(null) });
	}
}
