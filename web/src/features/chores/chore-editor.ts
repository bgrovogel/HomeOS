import {
	Component,
	computed,
	DestroyRef,
	inject,
	input,
	output,
	signal,
} from "@angular/core";
import * as v from "valibot";
import { profileOwners } from "../../core/hosting";
import { Button } from "../../shared/ui/button";
import { Card } from "../../shared/ui/card";
import { Dialog } from "../../shared/ui/dialog";
import { Field } from "../../shared/ui/field";
import { Icon } from "../../shared/ui/icon";
import { StatusMessage } from "../../shared/ui/status-message";

const shape = v.strictObject({
	id: v.string(),
	name: v.string(),
	person: v.string(),
	points: v.number(),
	start: v.string(),
	repeat: v.picklist(["once", "daily", "weekly"]),
});
type Chore = v.InferOutput<typeof shape>;
const endpoint = "/api/v1/household/chores";

@Component({
	selector: "homeos-chore-editor",
	imports: [Button, Card, Dialog, Field, Icon, StatusMessage],
	templateUrl: "./chore-editor.html",
	styleUrl: "./chore-editor.css",
})
export class ChoreEditor {
	/** Supplies the selected schedule day to new chore forms. */
	readonly selectedDay = input.required<string>();
	/** Notifies the schedule that the chore library changed. */
	readonly changed = output<void>();
	private readonly names = inject(profileOwners);
	protected readonly owners = computed(() => ["Family", ...this.names()]);
	protected readonly entries = signal<Chore[] | null>(null);
	protected readonly draft = signal<Chore | null>(null);
	protected readonly removal = signal<Chore | null>(null);
	protected readonly busy = signal(false);
	protected readonly error = signal("");
	private readonly lifecycle = new AbortController();

	constructor() {
		inject(DestroyRef).onDestroy(() => this.lifecycle.abort());
		void this.load();
	}

	protected async load() {
		this.busy.set(true);
		this.error.set("");
		try {
			const response = await fetch(endpoint, {
				cache: "no-store",
				signal: this.deadline(),
			});
			if (!response.ok) throw new Error();
			this.entries.set(v.parse(v.array(shape), await response.json()));
		} catch {
			if (!this.lifecycle.signal.aborted)
				this.error.set("Could not load the chore library.");
		} finally {
			this.busy.set(false);
		}
	}

	protected edit(item?: Chore) {
		this.error.set("");
		this.removal.set(null);
		this.draft.set(
			item ?? {
				id: "",
				name: "",
				person: "Family",
				points: 5,
				start: this.selectedDay(),
				repeat: "once",
			},
		);
	}

	protected chooseRemoval(item: Chore) {
		this.error.set("");
		this.draft.set(null);
		this.removal.set(item);
	}

	protected cancel() {
		this.draft.set(null);
		this.removal.set(null);
		this.error.set("");
	}

	protected save(form: HTMLFormElement, id: string) {
		const fields = new FormData(form);
		return this.write(id, id ? "PUT" : "POST", {
			name: fields.get("name"),
			person: fields.get("person"),
			points: Number(fields.get("points")),
			start: fields.get("start"),
			repeat: fields.get("repeat"),
		});
	}

	protected remove(id: string) {
		return this.write(id, "DELETE");
	}

	private async write(
		id: string,
		method: "POST" | "PUT" | "DELETE",
		data?: object,
	) {
		if (this.busy()) return;
		this.busy.set(true);
		this.error.set("");
		try {
			const response = await fetch(
				id ? `${endpoint}/${encodeURIComponent(id)}` : endpoint,
				{
					method,
					...(data
						? {
								headers: { "Content-Type": "application/json" },
								body: JSON.stringify(data),
							}
						: {}),
					signal: this.deadline(),
				},
			);
			if (response.status === 400) {
				this.error.set("Check the chore name, owner, schedule and points.");
				return;
			}
			if (!response.ok) throw new Error();
			this.cancel();
			this.changed.emit();
			await this.load();
		} catch {
			if (!this.lifecycle.signal.aborted)
				this.error.set(
					"Could not confirm the change. Reopen the chore library to check.",
				);
		} finally {
			this.busy.set(false);
		}
	}

	private deadline() {
		return AbortSignal.any([this.lifecycle.signal, AbortSignal.timeout(5000)]);
	}
}
