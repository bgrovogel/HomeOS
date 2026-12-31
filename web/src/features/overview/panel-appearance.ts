import {
	ChangeDetectorRef,
	Component,
	computed,
	type ElementRef,
	inject,
	input,
	linkedSignal,
	output,
	viewChild,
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
	readonly changed = output<{
		panel: T;
		style: PanelStyle;
		typing?: symbol | undefined;
	}>();
	private headingEdit = Symbol();
	protected beginHeading() {
		this.headingEdit = Symbol();
	}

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
	/** Selection belongs to the dashboard editor, including newly created copies. */
	readonly selection = input<T>();
	/** Active layout identity for widget-scoped confirmations. */
	readonly dashboardId = input.required<string>();
	/** Notify the display when the user changes the active widget. */
	readonly selectedPanel = output<T>();
	/** Whether this layout can accept another widget. */
	readonly canCopy = input(false);
	/** Only surplus instances can be removed from the layout. */
	readonly isCopy = input(false);
	/** Insert an independent widget after the selected one. */
	readonly duplicated = output<T>();
	/** Forget the selected copy without touching its source. */
	readonly removed = output<T>();
	protected readonly confirmRemoval = linkedSignal<string, T | null>({
		source: this.dashboardId,
		computation: () => null,
	});
	protected readonly current = computed(
		() =>
			this.selection() ??
			this.panels().find((panel) => this.visible()[panel]) ??
			this.panels()[0],
	);
	protected readonly currentStyle = computed(() => {
		const panel = this.current();
		return panel ? this.styles()[panel] : undefined;
	});
	protected readonly tokens = styleTokens;
	protected readonly actionHint = computed(() => {
		switch (this.current()?.replace(/ copy [0-9]+$/, "")) {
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

	private readonly editor =
		viewChild.required<ElementRef<HTMLDetailsElement>>("widgetEditor");
	private readonly picker = viewChild<ElementRef<HTMLSelectElement>>("widget");
	/** Open the appearance controls and move keyboard focus to the widget selector. */
	openEditor() {
		this.editor().nativeElement.open = true;
		this.picker()?.nativeElement.focus();
	}
	protected choose(value: string) {
		const panel = this.panels().find((name) => name === value);
		if (panel) {
			this.confirmRemoval.set(null);
			this.selectedPanel.emit(panel);
			this.view.detectChanges();
		}
	}

	protected change(panel: T, key: keyof PanelStyle, value: string) {
		this.changed.emit({
			panel,
			style: panelStyle({ ...this.styles()[panel], [key]: value }),
			typing: key === "heading" ? this.headingEdit : undefined,
		});
	}

	protected reset(panel: T) {
		this.changed.emit({ panel, style: panelStyle(null) });
	}
}
