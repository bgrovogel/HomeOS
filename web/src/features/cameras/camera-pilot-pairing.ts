import { Component, DestroyRef, inject, signal } from "@angular/core";
import { Button } from "../../shared/ui/button";
import { Field } from "../../shared/ui/field";
import { StatusMessage } from "../../shared/ui/status-message";
import {
	checkCameraStorage,
	clearCameraProof,
	createCameraProof,
	readCameraProof,
	saveCameraProof,
	watchCameraTrust,
} from "./camera-pilot-proof";
import { DisplayManager } from "./display-manager";

const endpoint = "/api/v1/camera-pilot/session";
const messages = {
	checking: "Checking camera access…",
	unpaired: "This browser is unpaired.",
	paired: "This browser is paired.",
	trusted: "Trusted display. Camera access stays on until you remove it.",
	unavailable: "Camera pairing could not be checked.",
} as const;
type PairingState = keyof typeof messages;

/** Pairs a browser for the explicitly enabled local camera pilot. */
@Component({
	selector: "homeos-camera-pilot-pairing",
	imports: [Button, DisplayManager, Field, StatusMessage],
	styleUrl: "./camera-access.css",
	templateUrl: "./camera-pilot-pairing.html",
})
export class CameraPilotPairing {
	protected readonly state = signal<PairingState>("checking");
	protected readonly busy = signal(false);
	protected readonly error = signal("");
	protected readonly messages = messages;
	protected readonly displayId = signal("");

	constructor() {
		const lifetime = new AbortController();
		inject(DestroyRef).onDestroy(() => lifetime.abort());
		watchCameraTrust(lifetime.signal, () => void this.refresh());
		void this.refresh();
	}

	protected async refresh() {
		this.state.set("checking");
		this.error.set("");
		try {
			const response = await this.request("GET", readCameraProof());
			this.displayId.set(response.headers.get("X-HomeOS-Display-Id") ?? "");
			const trusted =
				response.headers.get("X-HomeOS-Camera-Access") === "trusted";
			this.state.set(
				response.ok
					? trusted
						? "trusted"
						: "paired"
					: response.status === 401
						? "unpaired"
						: "unavailable",
			);
		} catch {
			this.state.set("unavailable");
		}
	}

	protected async pair(field: HTMLInputElement, trusted: boolean) {
		const code = field.value.trim();
		field.value = "";
		await this.change(
			"POST",
			trusted ? "trusted" : "paired",
			"That code was declined. Check whether it expired or was already used.",
			code,
		);
	}

	protected async revoke() {
		await this.change(
			"DELETE",
			"unpaired",
			"Could not remove camera access. Try again.",
		);
	}

	private async change(
		method: "POST" | "DELETE",
		state: PairingState,
		failure: string,
		code?: string,
	) {
		if (this.busy()) return;
		this.busy.set(true);
		this.error.set("");
		try {
			const trusted = state === "trusted";
			const proof = method === "POST" ? createCameraProof() : readCameraProof();
			if (!proof) {
				await this.refresh();
				return;
			}
			if (method === "POST") checkCameraStorage(trusted);
			const response = await this.request(method, proof, code, trusted);
			const expiredTab =
				method === "DELETE" &&
				response.status === 401 &&
				this.state() === "paired";
			if (!response.ok && !expiredTab) {
				this.error.set(failure);
				return;
			}
			if (method === "POST") {
				saveCameraProof(proof, trusted);
			} else {
				clearCameraProof(proof);
			}
			this.displayId.set(response.headers.get("X-HomeOS-Display-Id") ?? "");
			this.state.set(state);
		} catch {
			this.error.set(
				method === "DELETE"
					? "Removal was not confirmed. Check access again before leaving this display."
					: "Check that HomeOS is running and browser storage is allowed, then try again.",
			);
		} finally {
			this.busy.set(false);
		}
	}

	private request(
		method: "GET" | "POST" | "DELETE",
		proof: string | null,
		code?: string,
		trusted = false,
	) {
		return fetch(endpoint, {
			method,
			cache: "no-store",
			signal: AbortSignal.timeout(5000),
			...(code === undefined
				? { headers: { "X-HomeOS-Camera-Proof": proof ?? "" } }
				: {
						headers: { "Content-Type": "application/json" },
						body: JSON.stringify({ code, proof, trusted }),
					}),
		});
	}
}
