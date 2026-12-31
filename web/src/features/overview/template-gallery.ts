import { Component, computed, input, output, signal } from "@angular/core";
import { Button } from "../../shared/ui/button";
import { Field } from "../../shared/ui/field";
import { Icon } from "../../shared/ui/icon";
import type { Dashboards, Panel } from "./dashboards";
import { type LayoutTemplate, layoutTemplates } from "./layout-templates";

/** Read-only layout samples. Only the final create action writes a new board. */
@Component({
	selector: "homeos-layout-templates",
	imports: [Button, Field, Icon],
	templateUrl: "./template-gallery.html",
	styleUrl: "./template-gallery.css",
})
export class TemplateGallery {
	/** Dashboard collection for the selected display and profile. */
	readonly layouts = input.required<Dashboards>();
	/** Panels actually available on this host, including its camera capability. */
	readonly panels = input.required<readonly Panel[]>();
	/** Identify the target if creation will publish a shared layout. */
	readonly sharedWith = input.required<string>();
	/** Disable publishing while the linked profile is changing or requires reconciliation. */
	readonly blocked = input.required<boolean>();
	/** Return to the picker after a successful creation. */
	readonly created = output<void>();
	/** Return to dashboard management without saving a preview. */
	readonly cancelled = output<void>();

	protected readonly templates = computed(() =>
		layoutTemplates.filter((plan) =>
			plan.tiles.every((tile) => this.panels().includes(tile.type)),
		),
	);
	protected readonly current = signal<LayoutTemplate>(layoutTemplates[0]);
	protected readonly draft = signal<string | null>(null);
	protected readonly error = signal("");
	protected readonly suggestion = computed(() => {
		const title = this.current().title;
		const taken = new Set(
			this.layouts()
				.boards()
				.map((board) => board.name.toLowerCase()),
		);
		let candidate = title;
		for (let copy = 2; taken.has(candidate.toLowerCase()); copy++)
			candidate = title + " " + copy;
		return candidate;
	});
	protected choose(template: LayoutTemplate) {
		this.current.set(template);
		this.error.set("");
	}
	protected create(field: HTMLInputElement) {
		if (
			this.blocked() ||
			!this.templates().some((template) => template === this.current())
		)
			return;
		const problem = this.layouts().name(this.current(), field.value);
		if (problem) {
			this.error.set(problem);
			field.focus();
			return;
		}
		this.created.emit();
	}
}
