import { Component, signal } from "@angular/core";
import { bootstrapApplication } from "@angular/platform-browser";
import { Agenda } from "./agenda";
import { formatDay, parseRange } from "./contract";

@Component({
	imports: [Agenda],
	selector: "homeos-preview",
	template: `
 <main>
 <strong>HOMEOS / CALENDAR</strong>
 <h1>Import preview</h1>
 <p>See the 7 days before and 92 days after a date. This preview does not connect to your calendar.</p>
 <form (submit)="$event.preventDefault(); preview(day.value)">
 <label>Reference date<input #day required type="date" [disabled]="busy()" /></label>
 <button type="submit" [disabled]="busy()">Preview dates</button>
 </form>
 <output aria-live="polite">{{ message() }}</output>
 <homeos-calendar/></main>`,
})
class CalendarPreview {
	readonly message = signal("Choose a date to see the import range.");
	readonly busy = signal(false);
	async preview(day: string) {
		if (this.busy() || !day) return;
		this.busy.set(true);
		this.message.set("Checking dates…");
		try {
			const response = await fetch(
				`/api/v1/calendar/window?${new URLSearchParams({ day })}`,
				{ signal: AbortSignal.timeout(5000) },
			);
			if (!response.ok) throw new Error();
			const data = parseRange(await response.json());
			this.message.set(`${formatDay(data.start)} – ${formatDay(data.end)}`);
		} catch {
			this.message.set(
				"Could not load the preview. Check the date and try again.",
			);
		} finally {
			this.busy.set(false);
		}
	}
}
bootstrapApplication(CalendarPreview);
