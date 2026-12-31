import { Component, input, linkedSignal, output, signal } from "@angular/core";
import { Button } from "../../shared/ui/button";
import { Field } from "../../shared/ui/field";
import type { Dashboards } from "./dashboards";
import type { DisplayLayouts } from "./display-layouts";

/** Switch and manage named dashboards saved on this display. */
@Component({
	selector: "homeos-dashboards",
	imports: [Button, Field],
	templateUrl: "./dashboard-picker.html",
	styleUrl: "./dashboard-picker.css",
})
export class DashboardPicker {
	/** Layout collection for the current display. */
	readonly layouts = input.required<Dashboards>();
	/** Local screen identity, profile switcher and optional hub connection. */
	readonly display = input.required<DisplayLayouts>();
	/** Jump from the switcher to the widget editor. */
	readonly editWidgets = output<void>();
	/** Apply the last layout edit in reverse, including any display zoom reset. */
	readonly undoEdit = output<void>();
	protected readonly error = signal("");
	protected readonly confirming = linkedSignal({
		source: () => this.display().editorKey(),
		computation: () => false,
	});
	protected undo(picker: HTMLSelectElement) {
		this.confirming.set(false);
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
		this.error.set("");
		this.confirming.set(false);
	}
}
