import {
	Component,
	computed,
	input,
	linkedSignal,
	output,
	signal,
} from "@angular/core";
import { Button } from "../../shared/ui/button";
import { Field } from "../../shared/ui/field";
import type { Dashboards, Panel } from "./dashboards";
import type { DisplayLayouts } from "./display-layouts";
import { LayoutBackupPanel } from "./layout-backup-panel";
import { TemplateGallery } from "./template-gallery";

/** Switch and manage named dashboards saved on this display. */
@Component({
	selector: "homeos-dashboards",
	imports: [Button, Field, TemplateGallery, LayoutBackupPanel],
	templateUrl: "./dashboard-picker.html",
	styleUrl: "./dashboard-picker.css",
})
export class DashboardPicker {
	/** Layout collection for the current display. */
	readonly layouts = input.required<Dashboards>();
	/** Widget types available on the current host. */
	readonly panels = input.required<readonly Panel[]>();
	/** Local screen identity, profile switcher and optional hub connection. */
	readonly display = input.required<DisplayLayouts>();
	/** Jump from the switcher to the widget editor. */
	readonly editWidgets = output<void>();
	/** Apply the last layout edit in reverse, including any display zoom reset. */
	readonly undoEdit = output<void>();
	protected readonly error = signal("");
	// Keep a private draft across hub acknowledgments, never across displays or boards.
	private readonly draftKey = computed(
		() => this.display().scope() + ":" + this.layouts().active().id,
	);
	// Recreate the review when its destination or the layouts being replaced change.
	// In-place widget preferences are private and are not part of this decision.
	protected readonly reviewScope = computed(() => ({
		target: this.display().editorKey(),
		boards: this.layouts().boards(),
	}));
	protected readonly backupOpen = linkedSignal({
		source: this.draftKey,
		computation: () => false,
	});
	protected readonly browsing = linkedSignal({
		source: this.draftKey,
		computation: () => false,
	});
	protected readonly confirming = linkedSignal({
		source: () => this.display().editorKey(),
		computation: () => false,
	});
	protected closeTools() {
		this.browsing.set(false);
		this.backupOpen.set(false);
	}
	protected openCreated(
		field: HTMLInputElement,
		manager: HTMLDetailsElement,
		picker: HTMLSelectElement,
	) {
		this.clear(field);
		manager.open = false;
		picker.focus();
		if (location.hash !== "#overview") location.hash = "overview";
	}
	protected undo(picker: HTMLSelectElement) {
		this.confirming.set(false);
		this.closeTools();
		this.undoEdit.emit();
		if (!this.layouts().undoLabel()) picker.focus();
	}
	protected switchTo(id: string, field: HTMLInputElement) {
		this.layouts().select(Number(id));
		this.clear(field);
	}
	protected submit(
		operation: "create" | "copy" | "rename",
		field: HTMLInputElement,
	) {
		const problem = this.layouts().name(operation, field.value);
		if (problem) {
			this.error.set(problem);
			field.focus();
			return;
		}
		this.clear(field);
	}
	protected clear(field: HTMLInputElement) {
		field.value = "";
		this.closeTools();
		this.error.set("");
		this.confirming.set(false);
	}
}
