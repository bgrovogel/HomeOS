import { Component, computed, input, output, signal } from "@angular/core";
import * as v from "valibot";
import { subscriptionLabels } from "./event-filters";
export const feedList = v.array(
	v.strictObject({
		owner: v.string(),
		stale: v.boolean(),
		id: v.optional(v.pipe(v.string(), v.uuid())),
		provider: v.optional(v.picklist(["Google", "Apple", "Outlook"])),
	}),
);
export type Feeds = v.InferOutput<typeof feedList>;
const samples: Record<string, string> = {
	Google: "https://calendar.google.com/calendar/ical/demo/sample.ics",
	Apple: "webcal://p01-caldav.icloud.com/published/2/sample",
	Outlook: "https://outlook.office365.com/owa/calendar/sample/calendar.ics",
};

function linkProblem(provider: string, url: string) {
	if (provider !== "Google") return "";
	const address = URL.parse(url);
	if (
		address?.origin !== "https://calendar.google.com" ||
		address.username ||
		address.password ||
		address.hash ||
		!address.pathname.startsWith("/calendar/ical/")
	) {
		return "A Google sharing link or invitation cannot sync events. Use the Secret address in iCal format under Integrate calendar.";
	}
	return "";
}

function subscriptionError(status: number) {
	switch (status) {
		case 400:
			return "Check the calendar owner and provider. Use the subscription address from the selected provider.";
		case 401:
		case 403:
			return "Check this display’s pairing in Settings, then try again.";
		case 409:
			return "Already linked or calendar limit reached.";
		case 502:
			return "HomeOS could not read this feed. Check that the iCal address is active and that HomeOS can reach your calendar provider.";
		default:
			return "Calendar update failed. Refresh the list before trying again.";
	}
}

@Component({
	selector: "homeos-subscriptions",
	template: `
 <details [open]="expanded()">
 <summary>Calendar subscriptions</summary>
 <p>{{demo()?"Development uses sample events. No account is contacted.":"Use a private ICS link. Events are read only. Everyone using this installation can see them."}}</p>
 @for(feed of feeds();track feed.id ?? $index){
 @if(feed.id){
 @let label = labels().get(feed.id) ?? 'Calendar';
 <div>{{label}} · {{feed.stale?'Out of date':'Connected'}}
 <button type="button" [disabled]="busy()" (click)="remove(feed.id, label)" [attr.aria-label]="'Remove '+label.replace(' · ', ' for ')">Remove</button>
 </div>
 }
 }
  @if(!demo()){
 <div class="instructions" aria-live="polite">
 @switch(provider()){
 @case("Google"){
 <strong>Where to find your Google calendar link</strong>
 <ol>
 <li>Open Google Calendar on a computer and go to Settings.</li>
 <li>Choose the calendar under Settings for my calendars, then Integrate calendar.</li>
 <li>Copy the Secret address in iCal format and paste it in Private calendar link. Keep it private.</li>
 </ol>
 <p>Shared with you? If the secret address is missing, the owner can connect it here. Work or school accounts may restrict access.</p>
 }
 @case("Apple"){<p>Use the iCloud subscription address that starts with webcal://. Keep the address private.</p>}
 @case("Outlook"){<p>From Outlook’s calendar publishing settings, copy the ICS address. The HTML link opens a web page.</p>}
 }
 </div>
 }
 <form #form (submit)="$event.preventDefault();add(form)">
 <label>Provider<select name="provider" #service (change)="selectProvider(service.value)"><option>Google</option><option>Apple</option><option>Outlook</option></select></label>
 <label>Calendar owner<input required name="owner" maxlength="80" value="Family"/></label>
 @if(!demo()){
 <label>Private calendar link<input required name="url" maxlength="4096" (input)="message.set('');connected.set(false)" type="password" autocomplete="off" spellcheck="false" autocapitalize="off"/></label>
 }
 <button type="submit" [disabled]="busy()">{{busy()?'Connecting…':demo()?'Link sample calendar':'Link calendar'}}</button>
 </form>
 @if(connected()){<p role="status">Calendar connected. Imported events are read only.</p>}
 @if(message()){<p role="alert">{{message()}}</p>}
 </details>`,
	styleUrl: "./subscriptions.css",
})
export class Subscriptions {
	/** Shows the option to link a synthetic calendar in Development. */
	readonly demo = input.required<boolean>();
	/** Displays subscription ownership and the latest feed health. */
	readonly feeds = input.required<Feeds>();
	protected readonly labels = computed(() => subscriptionLabels(this.feeds()));
	/** Opens connection controls immediately when arriving from Settings. */
	readonly expanded = input(false);
	/** Signals that the parent should reload linked calendars and agenda data. */
	readonly changed = output<void>();
	protected readonly provider = signal("Google");
	protected readonly connected = signal(false);
	/** Updates the help for the chosen provider and clears the previous result. */
	protected selectProvider(provider: string) {
		this.provider.set(provider);
		this.message.set("");
		this.connected.set(false);
	}
	protected readonly busy = signal(false);
	protected readonly message = signal("");
	protected async add(form: HTMLFormElement) {
		const fields = new FormData(form);
		const provider = String(fields.get("provider"));
		const owner = String(fields.get("owner")).trim();
		const url = this.demo()
			? samples[provider]
			: String(fields.get("url") ?? "").trim();
		this.connected.set(false);
		const issue = linkProblem(provider, url ?? "");
		if (issue) {
			this.message.set(issue);
			form.querySelector<HTMLInputElement>("input[name=url]")?.focus();
			return;
		}
		if (
			await this.send("", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ provider, owner, url }),
			})
		) {
			form.reset();
			this.provider.set("Google");
			this.connected.set(true);
		}
	}
	protected async remove(id: string, label: string) {
		if (confirm(`Remove ${label} and its imported events from HomeOS?`))
			await this.send("/" + id, { method: "DELETE" });
	}
	private async send(path: string, options: RequestInit) {
		this.busy.set(true);
		this.connected.set(false);
		this.message.set("");
		try {
			const response = await fetch("/api/v1/calendar/feeds" + path, {
				...options,
				signal: AbortSignal.timeout(18000),
			});
			if (response.ok) {
				this.changed.emit();
				return true;
			}
			this.message.set(subscriptionError(response.status));
		} catch {
			this.message.set(
				"Unable to confirm this change. Reload before retrying.",
			);
		} finally {
			this.busy.set(false);
		}
		return false;
	}
}
