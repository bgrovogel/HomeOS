import { Component, input, output, signal } from "@angular/core";
import * as v from "valibot";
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
@Component({
	selector: "homeos-subscriptions",
	template: `
 <details [open]="expanded()">
 <summary>Calendar subscriptions</summary>
 <p>{{demo()?"Development uses sample events. No account is contacted.":"Use a private ICS link. Events are read only. Everyone using this installation can see them."}}</p>
 @for(feed of feeds();track feed.id){
 @if(feed.id){
 <div>{{feed.provider}} · {{feed.owner}} · {{feed.stale?'Out of date':'Connected'}}
 <button type="button" [disabled]="busy()" (click)="remove(feed.id)" [attr.aria-label]="'Remove '+feed.provider+' for '+feed.owner">Remove</button>
 </div>
 }
 }
 <form #form (submit)="$event.preventDefault();add(form)">
 <label>Provider<select name="provider"><option>Google</option><option>Apple</option><option>Outlook</option></select></label>
 <label>Calendar owner<input required name="owner" maxlength="80" value="Family"/></label>
 @if(!demo()){
 <label>Private calendar link<input required name="url" maxlength="4096" type="password" autocomplete="off"/></label>
 }
 <button type="submit" [disabled]="busy()">{{demo()?'Link sample calendar':'Link calendar'}}</button>
 </form>
 @if(message()){<p role="alert">{{message()}}</p>}
 </details>`,
	styles: `details{margin:1rem 0}summary{cursor:pointer;min-height:44px}select{font:inherit;display:block;min-height:46px}label,input{max-width:100%;box-sizing:border-box}div{padding:.5rem 0}button{min-height:44px}`,
})
export class Subscriptions {
	/** Shows the option to link a synthetic calendar in Development. */
	readonly demo = input.required<boolean>();
	/** Displays subscription ownership and the latest feed health. */
	readonly feeds = input.required<Feeds>();
	/** Opens connection controls immediately when arriving from Settings. */
	readonly expanded = input(false);
	/** Signals that the parent should reload linked calendars and agenda data. */
	readonly changed = output<void>();
	protected readonly busy = signal(false);
	protected readonly message = signal("");
	protected async add(form: HTMLFormElement) {
		const fields = new FormData(form);
		const provider = String(fields.get("provider"));
		const owner = String(fields.get("owner")).trim();
		const url = this.demo() ? samples[provider] : fields.get("url");
		if (
			await this.send("", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ provider, owner, url }),
			})
		)
			form.reset();
	}
	protected async remove(id: string) {
		if (confirm("Remove this calendar and its imported events from HomeOS?"))
			await this.send("/" + id, { method: "DELETE" });
	}
	private async send(path: string, options: RequestInit) {
		this.busy.set(true);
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
			this.message.set(
				response.status === 409
					? "Already linked or calendar limit reached."
					: "Could not update subscriptions. Check the owner, provider and calendar link.",
			);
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
