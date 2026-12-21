import { Component, input, output } from "@angular/core";

/** Accessible on/off switch with a 44 px touch target. */
@Component({
	selector: "hos-switch",
	templateUrl: "./switch.html",
	styleUrl: "./switch.css",
})
export class Switch {
	/** Visible label announced with the switch. */
	readonly label = input.required<string>();
	/** Current checked state. */
	readonly checked = input(false);
	/** Emits the next checked state. */
	readonly checkedChange = output<boolean>();

	/** Toggles the switch and announces the next state. */
	toggle() {
		this.checkedChange.emit(!this.checked());
	}
}
