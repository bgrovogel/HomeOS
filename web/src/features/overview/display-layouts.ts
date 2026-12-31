import { computed, type DestroyRef, signal } from "@angular/core";
import * as v from "valibot";
import { Dashboards, type FeatureKeys, type SharedBoards } from "./dashboards";

const hub = "/api/v1/household/layouts";
const directory = v.object({
	screen: v.pipe(v.string(), v.regex(/^[a-zA-Z0-9-]{1,80}$/)),
	label: v.string(),
	profiles: v.array(
		v.object({
			id: v.pipe(v.string(), v.regex(/^[A-Za-z0-9_-]{1,80}$/)),
			name: v.string(),
		}),
	),
});
const responseShape = v.object({
	revision: v.pipe(v.string(), v.regex(/^(?:[a-f0-9]{32})?$/)),
	boards: v.array(v.unknown()),
});
type Directory = v.InferOutput<typeof directory>;
type Reply = v.InferOutput<typeof responseShape>;
type Read = (name: string) => string | null;
type Save = (name: string, value: string) => boolean;
const ownerKey = "layout-profile";
const savedKey = "dashboards";

function cachedRevision(saved: string | null) {
	if (!saved) return null;
	try {
		const value = JSON.parse(saved) as {
			revision?: unknown;
			pending?: unknown;
		};
		if (
			typeof value.revision === "string" &&
			/^[0-9a-f]{32}$/.test(value.revision)
		)
			return { revision: value.revision, pending: value.pending === true };
	} catch {
		// Dashboards handles an unreadable layout. Do not start a link with an unknown version.
	}
	return null;
}

/** Per-screen layout choices. Sharing is enabled individually for each profile. */
export class DisplayLayouts {
	private timer: number | undefined;
	private generation = 0;
	private lastLocal: string | null = null;
	private closed = false;
	private readonly lifetime = new AbortController();
	private readonly selected = signal("");
	private readonly version = signal("");
	private readonly changes = signal(false);
	private readonly unavailable = signal(false);
	private readonly working = signal(false);
	/** Household members identified by durable IDs, scoped to the paired display. */
	readonly directory = signal<Directory | null>(null);
	/** Visible errors leave the current layout usable. */
	readonly warning = signal("");
	/** The browser's private layout or the current local replica of a linked profile. */
	readonly current;
	/** Block controls that would interrupt an outstanding write. */
	readonly busy = computed(() => this.working());
	/** Unique display, profile and library identity used for view reuse. */
	readonly scope = computed(() =>
		this.selected()
			? this.directory()?.screen +
				"." +
				this.selected() +
				(this.linked() ? ".shared" : ".private")
			: "display",
	);
	/** Key for invalidating destructive confirmations after switching or receiving changes. */
	readonly editorKey = computed(
		() =>
			this.scope() + ":" + this.version() + ":" + this.current().active().id,
	);
	/** Stable selection for the profile picker. */
	readonly owner = this.selected.asReadonly();
	/** Label for the switcher, including the browser-only default. */
	readonly label = computed(
		() =>
			this.directory()?.profiles.find((person) => person.id === this.owner())
				?.name ?? "This display",
	);
	/** True only after explicit sharing or joining an existing shared collection. */
	readonly linked = computed(() => !!this.version());
	/** Whether this display has edits still waiting to reach the hub. */
	readonly pending = this.changes.asReadonly();
	/** A paused replica with unsent changes can be reopened without replacing private layouts. */
	readonly draft = signal(false);
	/** The hub changed since the base of local edits. */
	readonly collision = signal(false);
	/** Revision seen when the person explicitly asks about sharing. */
	readonly offer = signal<Reply | null>(null);
	/** Short status for household displays. */
	readonly status = computed(() => {
		if (this.collision())
			return "Another screen changed this layout. Your changes are saved on this display.";
		if (this.unavailable())
			return "Hub unavailable. Keeping the layout here until reconnection.";
		if (this.pending()) return "Saving changes…";
		if (this.linked()) return "Up to date";
		return "";
	});

	/** Keep legacy local layouts available even on hosts without profile support. */
	constructor(
		private readonly read: Read,
		private readonly save: Save,
		private readonly keys: FeatureKeys,
		destroy: DestroyRef,
	) {
		this.current = signal(this.open(""));
		destroy.onDestroy(() => {
			this.closed = true;
			this.generation++;
			this.lifetime.abort();
			this.cancelTimer();
		});
		window.addEventListener("storage", () => this.checkLink(), {
			signal: this.lifetime.signal,
		});
		if (this.read(ownerKey)) void this.identify(true);
	}

	private open(scope: string) {
		this.lastLocal = scope ? this.read(scope) : null;
		return new Dashboards(
			(name) =>
				scope
					? name === savedKey
						? this.localSnapshot(scope)
						: null
					: this.read(name),
			(name, value, broadcast) =>
				this.write(scope || name, value, !!scope, broadcast),
			this.keys,
			!scope,
			scope ? () => this.changed() : undefined,
		);
	}

	private localSnapshot(scope: string) {
		const current = this.read(scope);
		if (current !== this.lastLocal) return "stale";
		if (!current || !this.linked()) return current;
		try {
			// Keep the field order used by Dashboards' stale-tab check.
			const library = JSON.parse(current) as Record<string, unknown>;
			delete library.revision;
			delete library.pending;
			return JSON.stringify(library);
		} catch {
			return current;
		}
	}

	private write(
		key: string,
		value: string,
		scoped: boolean,
		broadcast: boolean,
	) {
		const serialized =
			scoped && this.linked() ? this.stamp(value, broadcast) : value;
		const stored = this.save(key, serialized);
		if (scoped && stored) this.lastLocal = serialized;
		return stored;
	}

	private stamp(value: string, broadcast: boolean) {
		const library = JSON.parse(value) as Record<string, unknown>;
		return JSON.stringify({
			...library,
			revision: this.version(),
			pending: broadcast || this.changes(),
		});
	}

	/** Validate membership on this hub before restoring a previous selection. */
	async identify(resume = false) {
		if (this.busy()) return;
		this.working.set(true);
		try {
			const response = await fetch(hub, {
				cache: "no-store",
				signal: this.timeout(),
			});
			if (!response.ok) throw Error();
			const available = v.parse(directory, await response.json());
			if (this.closed) return;
			if (this.directory() && this.directory()?.screen !== available.screen)
				this.choose("");
			this.directory.set(available);
			this.warning.set("");
			const stored = this.read(ownerKey);
			if (resume) {
				const person = available.profiles.find(
					(profile) => stored === available.screen + "." + profile.id,
				);
				if (person) this.choose(person.id);
				else this.save(ownerKey, "");
			} else if (
				this.owner() &&
				!available.profiles.some((member) => member.id === this.owner())
			) {
				this.choose("");
			}
		} catch {
			this.warning.set(
				"Cannot load layout profiles. Check the hub connection and try again.",
			);
		} finally {
			this.working.set(false);
		}
	}

	private prefix(person: string) {
		return person ? this.directory()?.screen + "." + person : "";
	}

	/** Change local layout profile without enabling sharing. */
	choose(person: string) {
		if (
			person &&
			!this.directory()?.profiles.some((member) => member.id === person)
		)
			return;
		this.cancelTimer();
		this.generation++;
		this.selected.set(person);
		const prefix = this.prefix(person);
		const remembered = this.save(ownerKey, prefix);
		const connection = "layouts." + prefix + ".shared";
		const remote =
			prefix && this.read("sync." + prefix) === connection ? connection : null;
		const cached = remote ? cachedRevision(this.read(remote)) : null;
		this.version.set(cached?.revision ?? "");
		this.changes.set(cached?.pending ?? false);
		this.collision.set(false);
		this.unavailable.set(false);
		this.warning.set(
			remembered
				? ""
				: "Storage unavailable. This selection only lasts until reload.",
		);
		this.offer.set(null);
		this.draft.set(
			!!prefix && !cached && !!cachedRevision(this.read(connection))?.pending,
		);
		this.current.set(this.open(this.storageName()));
		if (cached) this.schedule(50);
	}

	private storageName() {
		return this.owner() ? "layouts." + this.scope() : "";
	}

	private timeout() {
		return AbortSignal.any([this.lifetime.signal, AbortSignal.timeout(6500)]);
	}

	private async exchange(update?: SharedBoards): Promise<Reply> {
		const reply = await fetch(hub + "/" + encodeURIComponent(this.owner()), {
			method: update ? "PUT" : "GET",
			cache: "no-store",
			signal: this.timeout(),
			...(update
				? {
						headers: { "Content-Type": "application/json" },
						body: JSON.stringify({ revision: this.version(), boards: update }),
					}
				: {}),
		});
		if (!reply.ok) throw Error(String(reply.status));
		return v.parse(responseShape, await reply.json());
	}

	/** Read the profile's sharing status before the user decides whether to join. */
	async prepare() {
		if (this.busy() || !this.owner() || this.draft()) return;
		const generation = this.generation;
		this.warning.set("");
		this.working.set(true);
		try {
			const result = await this.exchange();
			if (generation === this.generation) this.offer.set(result);
		} catch {
			this.warning.set("Could not check for shared dashboards. Try again.");
		} finally {
			this.working.set(false);
		}
	}

	/** Upload only the first shared version, or open a separate shared replica. */
	async start() {
		const proposed = this.offer();
		if (!proposed || this.busy() || !this.owner()) return;
		const generation = this.generation;
		const source = this.current();
		this.working.set(true);
		try {
			if (source.conflict() || source.recovered()) throw Error();
			const shared = source.share();
			const result = proposed.revision ? proposed : await this.exchange(shared);
			if (generation !== this.generation) return;
			if (!result.revision) throw Error();
			const prefix = this.prefix(this.owner());
			const key = "layouts." + prefix + ".shared";
			const cached = this.read(key);
			if (cachedRevision(cached)?.pending || this.read("sync." + prefix))
				throw Error();
			const previous = cached ? this.open(key) : source;
			const incoming = previous.prepare(result.boards, source.active().id);
			const prepared = JSON.stringify({
				...incoming,
				revision: result.revision,
				pending: false,
			});
			if (!this.save(key, prepared) || !this.save("sync." + prefix, key))
				throw Error();
			this.choose(this.owner());
		} catch {
			this.offer.set(null);
			this.warning.set(
				"Could not connect. Check storage and the latest hub version before trying again.",
			);
		} finally {
			this.working.set(false);
		}
	}

	/** Return to the original private dashboards without changing another display. */
	disconnect() {
		const owner = this.owner();
		if (!this.save("sync." + this.prefix(owner), "")) {
			this.warning.set("Could not stop syncing. Check storage and retry.");
			return;
		}
		this.choose(owner);
	}

	/** Reopen the paused replica and use the usual version check to reconcile edits. */
	resumeDraft() {
		if (!this.draft() || this.busy()) return;
		const prefix = this.prefix(this.owner());
		const key = "layouts." + prefix + ".shared";
		if (this.save("sync." + prefix, key)) this.choose(this.owner());
		else this.warning.set("Could not resume sync. Check storage and retry.");
	}

	private checkLink() {
		if (!this.linked()) return false;
		if (this.read("sync." + this.prefix(this.owner())) === this.storageName())
			return true;
		this.choose(this.owner());
		return false;
	}

	private changed() {
		if (!this.linked()) return;
		this.changes.set(true);
		this.schedule(550);
	}

	private cancelTimer() {
		if (this.timer !== undefined) clearTimeout(this.timer);
		this.timer = undefined;
	}

	private schedule(delay: number) {
		this.cancelTimer();
		if (this.closed || !this.linked() || this.collision()) return;
		this.timer = window.setTimeout(() => void this.refresh(), delay);
	}

	/** Refresh a link. Outdated edits require an explicit decision before overwriting. */
	async refresh(takeHub = false) {
		if (!this.checkLink()) return;
		if (this.busy()) {
			this.schedule(1200);
			return;
		}
		this.cancelTimer();
		const library = this.current();
		if (library.conflict() || library.recovered()) return;
		if (this.read(this.storageName()) !== this.lastLocal) {
			library.conflict.set(true);
			return;
		}
		const generation = this.generation;
		const edits = this.changes();
		const candidate = library.share();
		this.working.set(true);
		try {
			const writing = edits && !takeHub;
			const result = await this.exchange(writing ? candidate : undefined);
			if (this.generation !== generation || !this.checkLink()) return;
			this.unavailable.set(false);
			if (!result.revision) throw Error("409");
			if (this.read(this.storageName()) !== this.lastLocal) {
				library.conflict.set(true);
				return;
			}
			if (this.version() === result.revision && !takeHub) return;
			const changedDuringRequest =
				JSON.stringify(candidate) !== JSON.stringify(library.share());
			if (!writing && changedDuringRequest) {
				this.collision.set(true);
				return;
			}
			const incoming = writing ? null : library.prepare(result.boards);
			this.version.set(result.revision);
			this.changes.set(changedDuringRequest);
			this.collision.set(false);
			if (incoming) library.receive(incoming);
			else library.checkpoint();
		} catch (error) {
			if (this.generation !== generation) return;
			if (error instanceof Error && error.message === "409")
				this.collision.set(true);
			else this.unavailable.set(true);
		} finally {
			this.working.set(false);
			if (generation === this.generation)
				this.schedule(
					this.unavailable() ? 30000 : this.pending() ? 600 : 15000,
				);
		}
	}
}
