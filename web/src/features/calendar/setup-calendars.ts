import { Component, effect, inject, output, signal } from "@angular/core";
import * as v from "valibot";
import { hosting } from "../../core/hosting";
import { type Feeds, feedList, Subscriptions } from "./subscriptions";

/** Calendar connection management inside HomeOS Settings. */
@Component({
	selector: "homeos-setup-calendars",
	imports: [Subscriptions],
	template: `
		<section class="connection-panel" aria-labelledby="calendar-connection-title">
			<h2 id="calendar-connection-title">Calendar connections</h2>
			@if (!demo) {
				<details class="connection-help">
					<summary>How to connect a calendar</summary>
					<p>Copy the private ICS subscription link from your calendar provider. Choose Google, Apple, or Outlook below, assign the calendar to a household member, and paste the link.</p>
					<p>Subscriptions display events in HomeOS. Edit subscribed events in your calendar provider.</p>
				</details>
			}
			@if (error()) {
				<p role="alert">{{ error() }}</p>
				<button type="button" (click)="reload.update(increment)">Retry</button>
			} @else {
				<homeos-subscriptions
					[demo]="demo"
					[feeds]="feeds()"
					[expanded]="true"
					(changed)="connectionChanged()"
				/>
			}
		</section>
	`,
})
export class SetupCalendars {
	/** Refreshes the shared calendar after a connection changes. */
	readonly changed = output<void>();
	protected readonly demo = inject(hosting)?.profile === "Development";
	protected readonly feeds = signal<Feeds>([]);
	protected readonly error = signal("");
	protected readonly reload = signal(0);
	protected readonly increment = (version: number) => version + 1;

	constructor() {
		effect((cleanup) => {
			this.reload();
			const request = new AbortController();
			cleanup(() => request.abort());
			void this.refresh(request.signal);
		});
	}

	protected connectionChanged() {
		this.reload.update(this.increment);
		this.changed.emit();
	}

	private async refresh(cancel: AbortSignal) {
		this.error.set("");
		try {
			const response = await fetch("/api/v1/calendar/feeds", {
				cache: "no-store",
				signal: AbortSignal.any([cancel, AbortSignal.timeout(5000)]),
			});
			if (!response.ok) throw new Error("Calendar connections unavailable");
			const data = await response.json();
			if (!cancel.aborted) this.feeds.set(v.parse(feedList, data));
		} catch {
			if (!cancel.aborted)
				this.error.set("Could not load calendar connections. Try again.");
		}
	}
}
