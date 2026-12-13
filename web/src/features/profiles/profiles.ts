import { Component, DestroyRef, inject, signal } from "@angular/core";
import * as v from "valibot";
import { profileOwners } from "../../core/hosting";

const profile = v.strictObject({
	id: v.pipe(v.string(), v.nonEmpty()),
	name: v.pipe(v.string(), v.nonEmpty()),
	canRemove: v.boolean(),
	hasPhoto: v.optional(v.boolean(), false),
});
const catalog = v.array(profile);
const endpoint = "/api/v1/household/profiles";
type Member = v.InferOutput<typeof profile>;

@Component({
	selector: "homeos-profiles",
	templateUrl: "./profiles.html",
})
export class Profiles {
	protected readonly members = signal<Member[] | null>(null);
	protected readonly busy = signal(false);
	protected readonly error = signal("");
	protected readonly status = signal("");
	private readonly owners = inject(profileOwners);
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
			this.publish(v.parse(catalog, await response.json()));
		} catch {
			if (!this.lifecycle.signal.aborted)
				this.error.set("Could not load profiles. Try again.");
		} finally {
			this.busy.set(false);
		}
	}

	protected async add(field: HTMLInputElement) {
		const members = this.members();
		const name = field.value.trim();
		if (!members || this.busy() || !name) return;
		this.busy.set(true);
		this.error.set("");
		this.status.set("");
		try {
			const response = await fetch(endpoint, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ name }),
				signal: this.deadline(),
			});
			if (response.status === 409) {
				this.error.set("That name is already in use.");
				return;
			}
			if (response.status === 400) {
				this.error.set(
					"Choose a unique household name between 1 and 35 characters.",
				);
				return;
			}
			if (!response.ok) throw new Error();
			const member = v.parse(profile, await response.json());
			this.publish([...members, member]);
			field.value = "";
			this.status.set("Profile added.");
		} catch {
			if (!this.lifecycle.signal.aborted)
				this.error.set(
					"Could not confirm the change. Open Profiles again to check.",
				);
		} finally {
			this.busy.set(false);
		}
	}

	private publish(members: Member[]) {
		if (this.lifecycle.signal.aborted) return;
		this.members.set(members);
		this.owners.set(
			members.filter((member) => member.canRemove).map((member) => member.name),
		);
	}

	private deadline() {
		return AbortSignal.any([this.lifecycle.signal, AbortSignal.timeout(5000)]);
	}
}
