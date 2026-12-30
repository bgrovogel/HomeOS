import { Component, input, output } from "@angular/core";
import type { ReadPhase } from "../../core/read-state";
import { Button } from "./button";
import { StatusMessage } from "./status-message";

/** Feedback for a read, independent of edit and save errors on the same screen. */
@Component({
	selector: "homeos-read-notice",
	imports: [Button, StatusMessage],
	template: `
		@if (phase() === "loading") {
			<hos-status-message>{{ loading() || "Loading " + subject() + "…" }}</hos-status-message>
		} @else if (phase() === "unavailable" || phase() === "stale") {
			@if (phase() === "stale") {
				<hos-status-message tone="warning">Could not refresh {{ subject() }}. The last update may be out of date.</hos-status-message>
			} @else {
				<hos-status-message tone="danger">{{ failure() || "Could not load " + subject() + "." }}</hos-status-message>
			}
			@if (retryLabel()) {
				<hos-button type="button" [disabled]="disabled()" (click)="!disabled() && retry.emit()">{{ retryLabel() }}</hos-button>
			}
		}
	`,
	styles: `
		:host { display: grid; gap: var(--hos-space-2); min-width: 0; overflow-wrap: anywhere; }
		:host:empty { display: none; }
		hos-button { justify-self: start; }
	`,
})
export class ReadNotice {
	/** Current state of the read for the displayed selection. */
	readonly phase = input.required<ReadPhase>();
	/** Plain-language name of the information being read. */
	readonly subject = input.required<string>();
	/** Optional loading copy specific to the current screen. */
	readonly loading = input("");
	/** Optional initial failure message with feature-specific recovery guidance. */
	readonly failure = input("");
	/** Leave empty when a persistent reload action is already available. */
	readonly retryLabel = input("");
	/** Prevent a read that might interrupt an editor or pending save. */
	readonly disabled = input(false);
	/** Requests another read of the same data. */
	readonly retry = output<void>();
}
