import {
	Component,
	computed,
	DestroyRef,
	inject,
	input,
	output,
	signal,
} from "@angular/core";
import { Button } from "../../shared/ui/button";
import type { Dashboards } from "./dashboards";
import type { DisplayLayouts } from "./display-layouts";
import {
	backupLimit,
	encodeBackup,
	type LayoutBackup,
	parseBackup,
} from "./layout-backup";

/** Portable dashboard files for one profile. File selection only starts a review. */
@Component({
	selector: "homeos-layout-backup",
	imports: [Button],
	templateUrl: "./layout-backup-panel.html",
	styleUrl: "./layout-backup-panel.css",
})
export class LayoutBackupPanel {
	/** Dashboard collection to back up or replace. */
	readonly layouts = input.required<Dashboards>();
	/** Current display and sharing state, never read from the imported file. */
	readonly display = input.required<DisplayLayouts>();
	/** Focus the selected dashboard after a successful write. */
	readonly restored = output<void>();
	/** Dismiss the local file panel without applying a draft. */
	readonly closed = output<void>();
	private readonly lifetime = inject(DestroyRef);
	private attempt = 0;
	protected readonly preview = signal<LayoutBackup | null>(null);
	protected readonly error = signal("");
	protected readonly reading = signal(false);
	protected readonly confirmed = signal(false);
	protected readonly incoming = computed(
		() =>
			this.preview()?.boards.map((board) => ({
				id: board.id,
				name: board.name,
				total: board.tiles.length,
				shown: board.tiles.filter((tile) => tile.visible).length,
			})) ?? [],
	);
	protected readonly blocked = computed(() => {
		const library = this.layouts();
		const hub = this.display();
		if (library.recovered() || library.conflict())
			return "Refresh this display and check browser storage before restoring.";
		if (hub.collision()) return "Resolve the sync conflict before restoring.";
		if (hub.busy() || hub.pending())
			return "Wait for sync to finish before restoring.";
		return "";
	});
	protected download() {
		this.error.set("");
		try {
			const body = encodeBackup(this.layouts());
			const url = URL.createObjectURL(
				new Blob([body], { type: "application/json" }),
			);
			const link = document.createElement("a");
			link.href = url;
			link.download =
				"homeos-layouts-" + new Date().toISOString().slice(0, 10) + ".json";
			try {
				link.click();
			} finally {
				setTimeout(() => URL.revokeObjectURL(url), 30000);
			}
		} catch {
			this.error.set(
				"Could not create a compatible layout backup. Check this display's saved layouts.",
			);
		}
	}
	protected cancel() {
		this.attempt++;
		this.reading.set(false);
		this.confirmed.set(false);
		this.preview.set(null);
		this.error.set("");
	}
	protected async inspect(input: HTMLInputElement) {
		this.cancel();
		const file = input.files?.item(0);
		if (!file) return;
		if (file.size > backupLimit) {
			this.error.set("Choose a backup no larger than 512 KB.");
			return;
		}
		const attempt = this.attempt;
		this.reading.set(true);
		try {
			const raw = await file.arrayBuffer();
			if (this.lifetime.destroyed || attempt !== this.attempt) return;
			const text = new TextDecoder("utf-8", { fatal: true }).decode(raw);
			this.preview.set(parseBackup(text));
		} catch {
			if (attempt === this.attempt)
				this.error.set(
					"Choose a valid HomeOS layout backup (version 1). No layouts were changed.",
				);
		} finally {
			if (attempt === this.attempt) this.reading.set(false);
		}
	}
	protected restore() {
		const plan = this.preview();
		if (!plan || !this.confirmed() || this.blocked()) return;
		const problem = this.layouts().restoreBackup(plan);
		if (problem) {
			this.error.set(problem);
			this.confirmed.set(false);
			return;
		}
		this.cancel();
		this.restored.emit();
	}
}
