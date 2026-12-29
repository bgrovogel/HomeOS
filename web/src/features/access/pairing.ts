import { Component, signal } from "@angular/core";
import { Button } from "../../shared/ui/button";
import { Field } from "../../shared/ui/field";
import { StatusMessage } from "../../shared/ui/status-message";

/** The only screen an unpaired browser sees: it trades a one-time code for access. */
@Component({
	selector: "homeos-pairing",
	imports: [Button, Field, StatusMessage],
	templateUrl: "./pairing.html",
	styleUrl: "./access.css",
})
export class Pairing {
	protected readonly busy = signal(false);
	protected readonly error = signal("");

	protected async pair(code: string, name: string) {
		if (this.busy()) return;
		this.busy.set(true);
		this.error.set("");
		try {
			const response = await fetch("/api/v1/pairing", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ code: code.trim(), name: name.trim() }),
				signal: AbortSignal.timeout(5000),
			});
			if (response.ok) return location.reload();
			this.error.set(
				response.status === 401
					? "That code did not work. Get a new one from a paired screen or the hub."
					: "Could not pair. Check the device name and try again.",
			);
		} catch {
			this.error.set("Could not reach HomeOS. Try again.");
		}
		this.busy.set(false);
	}
}
