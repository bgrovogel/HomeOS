import { DatePipe } from "@angular/common";
import { Component, signal } from "@angular/core";
import * as v from "valibot";
import { whileVisible } from "../../core/live";
import { ReadState } from "../../core/read-state";
import { Button } from "../../shared/ui/button";
import { Dialog } from "../../shared/ui/dialog";
import { ReadNotice } from "../../shared/ui/read-notice";
import { StatusMessage } from "../../shared/ui/status-message";

const devices = v.array(
	v.object({
		id: v.string(),
		name: v.string(),
		paired: v.string(),
		lastSeen: v.string(),
		current: v.boolean(),
	}),
);
type Device = v.InferOutput<typeof devices>[number];
const issued = v.object({ code: v.string() });

/** The Settings section listing paired devices, with adding and removing. */
@Component({
	selector: "homeos-devices-with-access",
	imports: [ReadNotice, Button, DatePipe, Dialog, StatusMessage],
	templateUrl: "./devices-with-access.html",
	styleUrl: "./access.css",
})
export class DevicesWithAccess {
	protected readonly read = new ReadState();
	private latestRead = 0;
	protected readonly devices = signal<Device[]>([]);
	protected readonly code = signal("");
	protected readonly error = signal("");
	protected readonly busy = signal(false);
	protected readonly leaving = signal<Device | null>(null);

	constructor() {
		void this.load();
		whileVisible(() => void this.load());
	}

	protected async load() {
		if (!this.read.hasResult()) this.read.reset();
		const request = ++this.latestRead;
		try {
			const response = await fetch("/api/v1/pairing/devices", {
				cache: "no-store",
				signal: AbortSignal.timeout(5000),
			});
			if (!response.ok) throw new Error();
			const result = v.parse(devices, await response.json());
			if (request !== this.latestRead) return;
			this.devices.set(result);
			this.read.succeed();
		} catch {
			if (request === this.latestRead) this.read.fail();
		}
	}

	protected async add() {
		await this.change(async () => {
			const response = await this.send("/api/v1/pairing/codes", "POST");
			this.code.set(v.parse(issued, await response.json()).code);
		}, "Could not create a code.");
	}

	protected async remove(device: Device, confirmed = false) {
		if (device.current && !confirmed) return this.leaving.set(device);
		await this.change(async () => {
			await this.send(`/api/v1/pairing/devices/${device.id}`, "DELETE");
			if (device.current) return location.reload();
			// Removing a device also cancels the outstanding code.
			this.code.set("");
			await this.load();
		}, "Could not remove the device.");
	}

	private async send(url: string, method: string) {
		const response = await fetch(url, {
			method,
			signal: AbortSignal.timeout(5000),
		});
		if (!response.ok) throw new Error();
		return response;
	}

	private async change(work: () => Promise<void>, failure: string) {
		if (this.busy()) return;
		this.busy.set(true);
		this.error.set("");
		try {
			await work();
		} catch {
			this.error.set(failure);
		}
		this.busy.set(false);
	}
}
