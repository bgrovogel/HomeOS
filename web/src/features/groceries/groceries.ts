import { Component, computed, DestroyRef, inject, signal } from "@angular/core";
import * as v from "valibot";
import { whileVisible } from "../../core/live";
import { ReadState } from "../../core/read-state";
import { Button } from "../../shared/ui/button";
import { Card } from "../../shared/ui/card";
import { Dialog } from "../../shared/ui/dialog";
import { Field } from "../../shared/ui/field";
import { Icon } from "../../shared/ui/icon";
import { ReadNotice } from "../../shared/ui/read-notice";
import { StatusMessage } from "../../shared/ui/status-message";
import { addGroceries, type GroceryItem, pastedNames } from "./grocery-model";

const endpoint = "/api/v1/household/groceries";
const itemShape = v.array(
	v.strictObject({ name: v.pipe(v.string(), v.nonEmpty()), done: v.boolean() }),
);
type HistoryEntry = Readonly<{ before: GroceryItem[]; after: GroceryItem[] }>;

@Component({
	selector: "homeos-groceries",
	imports: [ReadNotice, Button, Card, Dialog, Field, Icon, StatusMessage],
	templateUrl: "./groceries.html",
	styleUrl: "./groceries.css",
})
export class Groceries {
	protected readonly items = signal<GroceryItem[]>([]);
	protected readonly revision = signal("");
	protected readonly busy = signal(false);
	protected readonly hideChecked = signal(false);
	protected readonly pasteOpen = signal(false);
	protected readonly readStatus = new ReadState();
	// An unchanged revision cannot tell two overlapping polls apart.
	private refreshVersion = 0;
	protected readonly error = signal("");
	protected readonly editing = signal<{
		index: number;
		revision: string;
		name: string;
	} | null>(null);
	protected readonly back = signal<HistoryEntry[]>([]);
	protected readonly forward = signal<HistoryEntry[]>([]);
	protected readonly visible = computed(() =>
		this.items()
			.map((item, index) => ({ ...item, index }))
			.filter((item) => !this.hideChecked() || !item.done)
			.sort((left, right) => Number(left.done) - Number(right.done)),
	);
	protected readonly hasChecked = computed(() =>
		this.items().some((item) => item.done),
	);
	protected readonly openCount = computed(
		() => this.items().filter((item) => !item.done).length,
	);
	private readonly lifecycle = new AbortController();

	constructor() {
		inject(DestroyRef).onDestroy(() => this.lifecycle.abort());
		void this.reload();
		whileVisible(() => void this.refresh());
	}

	protected async reload() {
		if (this.busy() || this.editing()) return;
		this.refreshVersion++;
		if (!this.readStatus.hasResult()) this.readStatus.reset();
		this.error.set("");
		this.busy.set(true);
		try {
			await this.read();
		} catch {
			if (!this.lifecycle.signal.aborted) this.readStatus.fail();
		} finally {
			this.busy.set(false);
		}
	}

	/** Picks up another screen's changes without disturbing work in progress. */
	private async refresh() {
		if (this.busy() || this.editing()) return;
		const seen = this.revision();
		const request = ++this.refreshVersion;
		const current = () =>
			request === this.refreshVersion &&
			this.revision() === seen &&
			!this.busy() &&
			!this.editing();
		try {
			const latest = await this.fetchList();
			if (!current()) return;
			this.readStatus.succeed();
			if (latest.revision === seen) return;
			this.items.set(latest.items);
			this.revision.set(latest.revision);
			// Undoing an older version would remove what the other screen added.
			this.back.set([]);
			this.forward.set([]);
		} catch {
			if (!this.lifecycle.signal.aborted && current()) this.readStatus.fail();
		}
	}

	protected async add(
		input: HTMLInputElement | HTMLTextAreaElement,
		bulk = false,
	) {
		const names = bulk
			? pastedNames(input.value)
			: [input.value.trim()].filter(Boolean);
		if (!names.length) return;
		if (await this.change(addGroceries(this.items(), names))) input.value = "";
	}

	protected edit(index: number) {
		const item = this.items()[index];
		if (!item) return;
		this.editing.set({ index, revision: this.revision(), name: item.name });
		this.error.set("");
	}

	protected async rename(field: HTMLInputElement) {
		const draft = this.editing();
		if (!draft) return;
		if (draft.revision !== this.revision()) {
			this.error.set("The list changed. Reopen the item before renaming it.");
			return;
		}

		const name = field.value.trim();
		if (
			!name ||
			this.items().some(
				(item, index) =>
					index !== draft.index &&
					item.name.toLowerCase() === name.toLowerCase(),
			)
		) {
			this.error.set("Enter a unique grocery name.");
			return;
		}

		if (
			await this.change(
				this.items().map((item, index) =>
					index === draft.index ? { ...item, name } : item,
				),
			)
		)
			this.editing.set(null);
	}

	protected async toggle(index: number, field: HTMLInputElement) {
		const saved = await this.change(
			this.items().map((item, position) =>
				position === index ? { ...item, done: field.checked } : item,
			),
		);
		if (!saved) field.checked = this.items()[index]?.done ?? false;
	}

	protected remove(index: number) {
		return this.change(
			this.items().filter((_, position) => position !== index),
		);
	}

	protected clearChecked() {
		return this.change(this.items().filter((item) => !item.done));
	}

	protected async history(undo: boolean) {
		const source = undo ? this.back : this.forward;
		const target = undo ? this.forward : this.back;
		const entry = source().at(-1);
		if (!entry || !(await this.write(undo ? entry.before : entry.after)))
			return;
		source.update((entries) => entries.slice(0, -1));
		target.update((entries) => [...entries, entry]);
	}

	private async change(after: GroceryItem[]) {
		const before = this.items();
		if (JSON.stringify(before) === JSON.stringify(after)) return true;
		if (!(await this.write(after))) return false;
		this.back.update((entries) => [...entries, { before, after }].slice(-20));
		this.forward.set([]);
		return true;
	}

	private async write(items: GroceryItem[]) {
		const revision = this.revision();
		if (!revision || this.busy()) return false;
		this.refreshVersion++;
		this.busy.set(true);
		this.error.set("");
		try {
			const response = await fetch(endpoint, {
				method: "PUT",
				headers: { "Content-Type": "application/json", "If-Match": revision },
				body: JSON.stringify(items),
				signal: this.deadline(),
			});
			if (response.status === 412) {
				this.readStatus.fail();
				await this.resolveConflict();
				return false;
			}
			if (response.status === 400) {
				this.error.set("Use unique grocery names of up to 240 characters.");
				return false;
			}
			const next = response.headers.get("etag");
			if (!response.ok || !next) throw new Error();
			this.items.set(items);
			this.revision.set(next);
			this.readStatus.succeed();
			return true;
		} catch {
			if (!this.lifecycle.signal.aborted)
				this.error.set(
					"Could not confirm the change. Try again to verify the list.",
				);
			return false;
		} finally {
			this.busy.set(false);
		}
	}

	private async resolveConflict() {
		this.revision.set("");
		this.back.set([]);
		this.forward.set([]);
		try {
			await this.read();
		} finally {
			this.error.set(
				"The grocery list changed on another screen. Review the latest list before retrying.",
			);
		}
	}

	private async read() {
		const latest = await this.fetchList();
		this.items.set(latest.items);
		this.revision.set(latest.revision);
		this.readStatus.succeed();
	}

	private async fetchList() {
		const response = await fetch(endpoint, {
			cache: "no-store",
			signal: this.deadline(),
		});
		const revision = response.headers.get("etag");
		if (!response.ok || !revision) throw new Error();
		return { items: v.parse(itemShape, await response.json()), revision };
	}

	private deadline() {
		return AbortSignal.any([this.lifecycle.signal, AbortSignal.timeout(5000)]);
	}
}
