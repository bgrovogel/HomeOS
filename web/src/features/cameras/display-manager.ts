import { Component, DestroyRef, inject, output, signal } from "@angular/core";
import * as v from "valibot";
import { Button } from "../../shared/ui/button";
import { Field } from "../../shared/ui/field";
import { StatusMessage } from "../../shared/ui/status-message";
import { readCameraProof } from "./camera-pilot-proof";
import { cameraPilotEndpoint } from "./camera-pilot-request";
import { cameraKeyShape } from "./paired-camera-catalog";

const guid = v.pipe(v.string(), v.uuid());
const registry = v.strictObject({
	cameras: v.array(v.strictObject({ key: cameraKeyShape, name: v.string() })),
	displays: v.array(
		v.strictObject({
			id: guid,
			version: guid,
			name: v.string(),
			trusted: v.boolean(),
			here: v.boolean(),
			cameras: v.array(cameraKeyShape),
		}),
	),
});
type Directory = v.InferOutput<typeof registry>;
type Display = Directory["displays"][number];

/** Lets a host operator edit grants without borrowing a display's credentials. */
@Component({
	selector: "homeos-display-manager",
	imports: [Button, Field, StatusMessage],
	templateUrl: "./display-manager.html",
	styleUrl: "./camera-access.css",
})
export class DisplayManager {
	/** Refresh the pairing indicator after changing this browser's access. */
	readonly changed = output<void>();
	protected readonly directory = signal<Directory | null>(null);
	protected readonly pending = signal("");
	protected readonly busy = signal(false);
	protected readonly message = signal("");
	private code = "";
	private readonly lifetime = new AbortController();
	private timeout = 0;

	constructor() {
		inject(DestroyRef).onDestroy(() => {
			this.lifetime.abort();
			this.lock();
		});
	}

	protected lock() {
		window.clearTimeout(this.timeout);
		this.code = "";
		this.pending.set("");
		this.directory.set(null);
		this.message.set("");
	}

	protected unlock(field: HTMLInputElement) {
		this.code = field.value.trim();
		field.value = "";
		void this.update();
	}

	protected save(display: Display, name: string, form: HTMLFormElement) {
		const cameras = new FormData(form).getAll("camera");
		void this.update(display, {
			method: "PUT",
			body: JSON.stringify({ name, cameras, version: display.version }),
		});
	}

	protected remove(display: Display) {
		void this.update(display, {
			method: "DELETE",
			headers: { "If-Match": `"${display.version}"` },
		});
	}

	protected async update(display?: Display, options?: RequestInit) {
		if (this.busy()) return;
		this.busy.set(true);
		this.message.set("");
		window.clearTimeout(this.timeout);
		try {
			if (display) {
				await this.request(`/${display.id}`, options);
				if (display.here) this.changed.emit();
			}
			const list = await this.request("");
			const directory = v.parse(registry, await list.json());
			this.directory.set(directory);
			this.pending.set("");
			this.timeout = window.setTimeout(() => this.lock(), 120000);
			if (display)
				this.message.set(
					options?.method === "DELETE" ? "Display removed." : "Access saved.",
				);
		} catch (error) {
			this.lock();
			this.message.set(
				error instanceof Error && error.message === "401"
					? "Check the management code on the host."
					: "Access could not be confirmed. Unlock again to see the latest settings.",
			);
		} finally {
			this.busy.set(false);
		}
	}

	private async request(path: string, options?: RequestInit) {
		const response = await fetch(`${cameraPilotEndpoint}/displays${path}`, {
			...options,
			cache: "no-store",
			redirect: "error",
			signal: AbortSignal.any([
				this.lifetime.signal,
				AbortSignal.timeout(8000),
			]),
			headers: {
				"X-HomeOS-Display-Manager": this.code,
				"X-HomeOS-Camera-Proof": readCameraProof() ?? "",
				"Content-Type": "application/json",
				...options?.headers,
			},
		});
		if (!response.ok) throw new Error(String(response.status));
		return response;
	}
}
