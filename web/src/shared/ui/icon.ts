import { Component, computed, input } from "@angular/core";
import { iconHref } from "./icon-catalog";

/** Renders a vendored Lucide icon as a current-colour mask. */
@Component({
	selector: "hos-icon",
	template: `<span class="glyph" aria-hidden="true" [style.--hos-icon-url]="mask()"></span>`,
	styleUrl: "./icon.css",
})
export class Icon {
	/** Vendored icon file name without the .svg suffix. */
	readonly name = input.required<string>();
	protected readonly mask = computed(() => `url("${iconHref(this.name())}")`);
}
