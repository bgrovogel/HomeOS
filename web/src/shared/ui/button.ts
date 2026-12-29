import { Component, input } from "@angular/core";

/** Visual hierarchy for shared actions. */
export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

/** Shared action button with a 44 px touch target and token focus ring. */
@Component({
	selector: "hos-button",
	templateUrl: "./button.html",
	styleUrl: "./button.css",
})
export class Button {
	/** Primary Save, secondary Cancel, quiet ghost, or destructive danger. */
	readonly variant = input<ButtonVariant>("secondary");
	/** Native button type. */
	readonly type = input<"button" | "submit">("button");
	/** Disables the control when true. */
	readonly disabled = input(false);
	/** Reflects the selection of a toggle button, omitted for ordinary actions. */
	readonly pressed = input<boolean | null>(null);
	/** Replaces the visible text when the action names a specific target. */
	readonly accessibleLabel = input("");
}
