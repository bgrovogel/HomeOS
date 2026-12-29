import { Component, DestroyRef, inject, signal } from "@angular/core";
import * as v from "valibot";
import { profileOwners } from "../../core/hosting";
import { Button } from "../../shared/ui/button";
import { Field } from "../../shared/ui/field";
import { preparePortrait } from "./portrait";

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
	imports: [Button, Field],
	selector: "homeos-profiles",
	templateUrl: "./profiles.html",
	styleUrl: "./profiles.css",
})
export class Profiles {
	protected readonly members = signal<Member[] | null>(null);
	protected readonly busy = signal(false);
	protected readonly error = signal("");
	protected readonly status = signal("");
	protected readonly activeAction = signal<{
		id: string;
		action: "rename" | "remove";
	} | null>(null);
	private readonly photoRevisions = signal<Record<string, number>>({});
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

	protected chooseAction(id: string, action: "rename" | "remove") {
		this.activeAction.set({ id, action });
		this.error.set("");
		this.status.set("");
	}

	protected cancelAction() {
		this.activeAction.set(null);
		this.error.set("");
	}

	protected rename(id: string, field: HTMLInputElement) {
		const name = field.value.trim();
		if (!name) {
			this.error.set("Enter a profile name.");
			return;
		}
		return this.changeMember(id, name);
	}

	protected remove(id: string) {
		return this.changeMember(id, null);
	}

	private async changeMember(id: string, name: string | null) {
		const members = this.members();
		if (!members || this.busy()) return;
		this.busy.set(true);
		this.error.set("");
		this.status.set("");
		try {
			const response = await fetch(`${endpoint}/${encodeURIComponent(id)}`, {
				method: name === null ? "DELETE" : "PUT",
				...(name === null
					? {}
					: {
							headers: { "Content-Type": "application/json" },
							body: JSON.stringify({ name }),
						}),
				signal: this.deadline(),
			});
			if (response.status === 409) {
				this.error.set(
					name === null
						? "This profile cannot be removed."
						: "That name is already in use.",
				);
				return;
			}
			if (response.status === 400) {
				this.error.set(
					"Choose a unique household name between 1 and 35 characters.",
				);
				return;
			}
			if (!response.ok) throw new Error();
			this.publish(
				name === null
					? members.filter((member) => member.id !== id)
					: members.map((member) =>
							member.id === id ? { ...member, name } : member,
						),
			);
			this.activeAction.set(null);
			this.status.set(
				name === null
					? "Profile removed. Assigned records moved to Family."
					: "Profile name updated.",
			);
		} catch {
			if (!this.lifecycle.signal.aborted)
				this.error.set(
					"Could not confirm the change. Open Profiles again to check.",
				);
		} finally {
			this.busy.set(false);
		}
	}

	protected portraitUrl(id: string) {
		return `${endpoint}/${encodeURIComponent(id)}/photo?revision=${this.photoRevisions()[id] ?? 0}`;
	}

	protected async changePhoto(id: string, input: HTMLInputElement) {
		const file = input.files?.[0];
		if (!file || this.busy()) return;
		try {
			await this.writePhoto(id, () => preparePortrait(file));
		} finally {
			input.value = "";
		}
	}

	protected removePhoto(id: string) {
		return this.writePhoto(id, () => Promise.resolve(null));
	}

	private async writePhoto(id: string, prepare: () => Promise<string | null>) {
		if (this.busy()) return;
		this.busy.set(true);
		this.error.set("");
		this.status.set("");
		try {
			const photo = await prepare();
			const response = await fetch(
				`${endpoint}/${encodeURIComponent(id)}/photo`,
				{
					method: "PUT",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ photo }),
					signal: this.deadline(),
				},
			);
			if (!response.ok) throw new Error();
			this.photoRevisions.update((revisions) => ({
				...revisions,
				[id]: (revisions[id] ?? 0) + 1,
			}));
			this.members.update(
				(members) =>
					members?.map((member) =>
						member.id === id ? { ...member, hasPhoto: photo !== null } : member,
					) ?? null,
			);
			this.status.set(photo ? "Photo updated." : "Photo removed.");
		} catch {
			if (!this.lifecycle.signal.aborted)
				this.error.set(
					"Could not confirm the photo change. Use a JPEG, PNG or WebP under 12 MB and reopen Profiles to check.",
				);
		} finally {
			this.busy.set(false);
		}
	}

	private publish(members: Member[]) {
		if (this.lifecycle.signal.aborted) return;
		this.members.set(members);
		const names = members
			.filter((member) => member.canRemove)
			.map((member) => member.name);
		this.owners.update((previous) =>
			previous.length === names.length &&
			previous.every((name, index) => name === names[index])
				? previous
				: names,
		);
	}

	private deadline() {
		return AbortSignal.any([this.lifecycle.signal, AbortSignal.timeout(5000)]);
	}
}
