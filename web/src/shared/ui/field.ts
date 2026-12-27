import { Component, input, ViewEncapsulation } from "@angular/core";

/** Labelled form field with optional hint and error text. */
@Component({
	selector: "hos-field",
	templateUrl: "./field.html",
	styleUrl: "./field.css",
	encapsulation: ViewEncapsulation.None,
})
export class Field {
	/** Visible label associated with the projected control. */
	readonly label = input.required<string>();
	/** ID of the projected control. */
	readonly controlId = input.required<string>();
	/** Optional supporting hint. */
	readonly hint = input("");
	/** Optional validation error. */
	readonly error = input("");
}
