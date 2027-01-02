import {
	Component,
	computed,
	type ElementRef,
	inject,
	input,
	output,
	signal,
	viewChild,
} from "@angular/core";
import { hosting, profileOwners } from "../../core/hosting";
import { Button } from "../../shared/ui/button";
import { Field } from "../../shared/ui/field";
import { type Draft, frequencies, parseDraft } from "./contract";

const collection = "/api/v1/calendar/appointments";
@Component({
	imports: [Button, Field],
	selector: "homeos-editor",
	templateUrl: "./editor.html",
	styleUrl: "./editor.css",
})
export class Editor {
	/** Matches each dialog label to its own calendar instance. */
	readonly suffix = input("");
	private readonly people = inject(profileOwners);
	protected readonly owners = computed(() => ["Family", ...this.people()]);
	protected readonly demo = inject(hosting)?.profile === "Development";
	protected readonly dialog =
		viewChild.required<ElementRef<HTMLDialogElement>>("dialog");
	/** Signals that the calendar should refresh when the editor closes. */
	readonly changed = output<void>();
	protected readonly busy = signal(false);
	protected readonly error = signal("");
	protected readonly source = signal<Draft | null>(null);
	protected readonly single = signal(false);
	protected readonly frequency = signal<string>("None");
	protected readonly frequencies = frequencies;
	protected readonly occurrence = signal("");
	private url = collection;
	private tag = "";
	private generation = 0;

	/** Opens a draft for the given date or loads the saved appointment and version. */
	async open(day: string, id?: string, person = "Family") {
		const version = ++this.generation;
		this.source.set(null);
		this.error.set("");
		this.tag = "";
		this.url = collection;
		this.occurrence.set(day);
		this.busy.set(true);
		this.dialog().nativeElement.showModal();
		try {
			let draft: Draft = {
				day,
				person: this.owners().includes(person) ? person : "Family",
				name: "",
				time: null,
				end: null,
				location: null,
				notes: null,
				category: null,
				repeat: "None",
				until: null,
			};
			if (id) {
				this.url = collection + "/" + encodeURIComponent(id);
				const response = await fetch(this.url, {
					cache: "no-store",
					signal: AbortSignal.timeout(5000),
				});
				const tag = response.headers.get("etag");
				if (!response.ok || !tag) throw new Error();
				draft = parseDraft(await response.json());
				if (version !== this.generation) return;
				this.tag = tag;
			}
			this.source.set(draft);
			this.single.set(draft.repeat !== "None");
			this.frequency.set(draft.repeat);
		} catch {
			if (version === this.generation)
				this.error.set("Event unavailable. Close and try again.");
		} finally {
			if (version === this.generation) this.busy.set(false);
		}
	}
	protected close() {
		this.generation++;
		this.source.set(null);
		this.dialog().nativeElement.close();
		this.changed.emit();
	}
	protected get editing() {
		return !!this.tag;
	}
	protected async save(form: HTMLFormElement, remove = false) {
		if (this.busy() || !this.source()) return;
		if (
			remove &&
			!confirm(
				this.single()
					? "Delete this occurrence?"
					: this.source()?.repeat === "None"
						? "Delete this event?"
						: "Delete the entire series?",
			)
		)
			return;
		const fields = new FormData(form);
		const text = (key: string) => String(fields.get(key) ?? "").trim();
		const repeat = this.single() ? "None" : text("repeat");
		const time = text("time"),
			end = text("end"),
			day = text("day");
		const until = repeat === "None" ? null : text("until") || null;
		if (!remove) {
			if (!text("name") || !day)
				return this.error.set("Enter a name and date.");
			if (end && (!time || end <= time))
				return this.error.set("End must follow start on the same day.");
			if (until && until < day)
				return this.error.set("Through must be on or after the event date.");
			if (repeat === "Weekdays" && [0, 6].includes(new Date(day).getUTCDay()))
				return this.error.set("Choose a weekday to start.");
		}
		const url =
			this.url + (this.single() ? "?occurrence=" + this.occurrence() : "");
		this.busy.set(true);
		this.error.set("");
		try {
			const response = await fetch(url, {
				method: remove ? "DELETE" : this.editing ? "PUT" : "POST",
				headers: {
					"Content-Type": "application/json",
					...(this.tag ? { "If-Match": this.tag } : {}),
				},
				body: remove
					? null
					: JSON.stringify({
							name: text("name"),
							person: text("person"),
							day,
							time: time ? time + ":00" : null,
							end: end ? end + ":00" : null,
							repeat,
							until,
							location: text("location"),
							notes: text("notes"),
							category: text("category") || null,
						}),
				signal: AbortSignal.timeout(5000),
			});
			if ([404, 412].includes(response.status))
				return this.error.set("This event changed. Cancel and reopen it.");
			if (!response.ok) throw new Error();
			this.close();
		} catch {
			this.error.set(
				"Could not confirm the change. Cancel and check the calendar before retrying.",
			);
		} finally {
			this.busy.set(false);
		}
	}
}
