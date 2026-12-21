import { Component, input } from "@angular/core";

/** Compact pill used for filters, status and home-control shortcuts. */
@Component({
	selector: "hos-chip",
	template: `<span class="hos-chip" [class.on]="pressed()"><ng-content /></span>`,
	styleUrl: "./chip.css",
})
export class Chip {
	/** Marks the chip as the current or active choice. */
	readonly pressed = input(false);
}
