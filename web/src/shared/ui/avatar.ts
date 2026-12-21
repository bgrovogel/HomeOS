import { Component, computed, input } from "@angular/core";
import { initialsFor, personSlot } from "./person";

/** Initials avatar coloured by person slot 1 to 8. */
@Component({
	selector: "hos-avatar",
	template: `<span class="hos-avatar" aria-hidden="true" [attr.data-person]="slot()">{{ initials() }}</span>`,
	styleUrl: "./avatar.css",
})
export class Avatar {
	/** Display label used only for initials. */
	readonly label = input.required<string>();
	/** Person colour slot from 1 to 8. */
	readonly person = input(1);
	protected readonly slot = computed(() => personSlot(this.person()));
	protected readonly initials = computed(() => initialsFor(this.label()));
}
