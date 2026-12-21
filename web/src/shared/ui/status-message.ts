import { Component, input } from "@angular/core";

/** Status tone for inline feedback. */
export type StatusTone = "info" | "success" | "warning" | "danger";

/** Inline status message for information, success, warning or danger. */
@Component({
	selector: "hos-status-message",
	template: `<p class="hos-status" [attr.data-tone]="tone()" [attr.role]="tone() === 'danger' ? 'alert' : 'status'"><ng-content /></p>`,
	styleUrl: "./status-message.css",
})
export class StatusMessage {
	/** Visual and semantic tone of the message. */
	readonly tone = input<StatusTone>("info");
}
