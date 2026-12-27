import {
	Component,
	type ElementRef,
	effect,
	input,
	output,
	viewChild,
} from "@angular/core";

let dialogCount = 0;

/** Modal dialog with labelled heading, focus placement and Escape to close. */
@Component({
	selector: "hos-dialog",
	templateUrl: "./dialog.html",
	styleUrl: "./dialog.css",
})
export class Dialog {
	/** Visible dialog title. */
	readonly heading = input.required<string>();
	/** Whether the dialog is open. */
	readonly open = input(false);
	/** Widens the panel for media such as the camera viewer. */
	readonly wide = input(false);
	/** Emits when the dialog asks to close. */
	readonly closed = output<void>();
	protected readonly headingId = `hos-dialog-${++dialogCount}`;
	private readonly panel = viewChild<ElementRef<HTMLDialogElement>>("panel");

	constructor() {
		effect(() => {
			const dialog = this.panel()?.nativeElement;
			if (!dialog) return;
			if (this.open() && !dialog.open) {
				dialog.showModal();
				const focusable = dialog.querySelector<HTMLElement>(
					"button, a, input, select, textarea",
				);
				focusable?.focus();
			} else if (!this.open() && dialog.open) {
				dialog.close();
			}
		});
	}

	/** Closes the dialog from the Close control or a completed action. */
	close() {
		this.closed.emit();
	}

	/** Treats the native cancel event, including Escape, as a close request. */
	onCancel(event: Event) {
		event.preventDefault();
		this.close();
	}
}
