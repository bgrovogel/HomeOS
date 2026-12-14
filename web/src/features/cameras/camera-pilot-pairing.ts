import { Component, signal } from "@angular/core";
import {
	cameraProofKey,
	createCameraProof,
	readCameraProof,
} from "./camera-pilot-proof";

const endpoint = "/api/v1/camera-pilot/session";
const messages = {
	checking: "Checking camera access…",
	unpaired: "This browser is unpaired.",
	paired: "This browser is paired.",
	unavailable: "Camera pairing could not be checked.",
} as const;
type PairingState = keyof typeof messages;

/** Pairs a browser for the explicitly enabled local camera pilot. */
@Component({
	selector: "homeos-camera-pilot-pairing",
	templateUrl: "./camera-pilot-pairing.html",
})
export class CameraPilotPairing {
	protected readonly state = signal<PairingState>("checking");
	protected readonly busy = signal(false);
	protected readonly error = signal("");
	protected readonly messages = messages;

	constructor() {
		void this.refresh();
	}

	protected async refresh() {
		this.state.set("checking");
		this.error.set("");
		try {
			const response = await this.request("GET");
			this.state.set(
				response.ok
					? "paired"
					: response.status === 401
						? "unpaired"
						: "unavailable",
			);
		} catch {
			this.state.set("unavailable");
		}
	}

	protected async pair(field: HTMLInputElement) {
		const code = field.value.trim();
		field.value = "";
		await this.change(
			"POST",
			"paired",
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
			const response = await this.request(method, code);
			if (response.ok || (method === "DELETE" && response.status === 401)) {
				if (method === "DELETE") sessionStorage.removeItem(cameraProofKey);
				this.state.set(state);
			} else {
				if (method === "POST") sessionStorage.removeItem(cameraProofKey);
				this.error.set(failure);
			}
		} catch {
			this.error.set("Could not reach HomeOS. Try again.");
		} finally {
			this.busy.set(false);
		}
	}

	private request(method: "GET" | "POST" | "DELETE", code?: string) {
		const proof = code === undefined ? readCameraProof() : createCameraProof();
		if (code !== undefined && proof !== null)
			sessionStorage.setItem(cameraProofKey, proof);
		return fetch(endpoint, {
			method,
			cache: "no-store",
			signal: AbortSignal.timeout(5000),
			...(code === undefined
				? { headers: { "X-HomeOS-Camera-Proof": proof ?? "" } }
				: {
						headers: { "Content-Type": "application/json" },
						body: JSON.stringify({ code, proof }),
					}),
		});
	}
}
