import { Component, input, signal } from "@angular/core";
import { Button } from "../../shared/ui/button";
import { Field } from "../../shared/ui/field";
import { formatDay, parseRange } from "./contract";

/** A date preview with an independent request, draft and status per widget. */
@Component({
	selector: "homeos-import-preview",
	imports: [Button, Field],
	templateUrl: "./import-preview.html",
})
export class ImportPreview {
	/** Stable suffix for the date input and its label. */
	readonly suffix = input("");
	protected readonly message = signal("Choose a date to see the import range.");
	protected readonly busy = signal(false);
	protected async preview(day: string) {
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
