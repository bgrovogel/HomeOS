import { Component, computed, DestroyRef, inject, signal } from "@angular/core";
import { Button } from "../../shared/ui/button";
import { Field } from "../../shared/ui/field";
import { StatusMessage } from "../../shared/ui/status-message";
import { DeviceFeed } from "./device-feed";
import {
	categoryOptions,
	connectionText,
	equipmentSummary,
	isUnavailable,
	statusText,
} from "./device-model";

const results: Record<string, string> = {
	linked: "Account linked. Check the refresh status below.",
	failed: "Sign-in expired or failed. Try linking again.",
};

/** The Settings card that links Home Assistant by account or long-lived token. */
@Component({
	selector: "homeos-home-assistant",
	imports: [Button, Field, StatusMessage],
	templateUrl: "./home-assistant.html",
	styleUrl: "./home-assistant.css",
})
export class HomeAssistant {
	protected readonly feed = inject(DeviceFeed);
	protected readonly busy = signal(false);
	protected readonly error = signal("");
	protected readonly result = signal(this.takeResult());
	protected readonly status = computed(() => {
		const snapshot = this.feed.snapshot();
		if (snapshot) return statusText(snapshot);
		return this.feed.unreachable() ? "Status unavailable" : "Checking…";
	});
	protected readonly connection = computed(() => {
		const snapshot = this.feed.snapshot();
		return snapshot ? connectionText(snapshot) : "";
	});
	protected readonly inventory = computed(() => {
		const snapshot = this.feed.snapshot();
		if (
			!snapshot ||
			snapshot.status === "disconnected" ||
			snapshot.status === "relink"
		)
			return null;
		const states = snapshot.entities;
		if (!states.length && snapshot.status !== "updated") return null;
		return {
			summary: equipmentSummary(states),
			categories: categoryOptions(states),
			missing: states.some(isUnavailable),
			cached: this.feed.unreachable() || snapshot.status !== "updated",
		};
	});
	protected readonly retrying = signal(false);

	protected async retry() {
		if (this.retrying()) return;
		this.retrying.set(true);
		try {
			await this.feed.refresh();
		} finally {
			this.retrying.set(false);
		}
	}
	protected readonly accountLinked = computed(
		() => this.feed.snapshot()?.connectionMethod === "account",
	);

	constructor() {
		this.feed.watch(inject(DestroyRef));
	}

	protected async link(address?: HTMLInputElement) {
		if (this.busy()) return;
		this.busy.set(true);
		this.error.set("");
		const location = await this.feed.beginAccountLink(address?.value.trim());
		if (location) {
			window.location.assign(location);
			return;
		}
		this.busy.set(false);
		this.error.set(
			address
				? "Could not start sign-in. Check the address and use HTTPS for another computer."
				: "Could not start sign-in. Check HomeOS.",
		);
	}

	protected async connect(
		url: HTMLInputElement,
		token: HTMLInputElement,
		confirmation: HTMLInputElement,
	) {
		if (this.busy()) return;
		this.busy.set(true);
		this.error.set("");
		this.result.set("");
		const saved = await this.feed.connect(
			url.value.trim(),
			token.value,
			confirmation.checked,
		);
		this.busy.set(false);
		if (!saved) {
			this.error.set(
				"Could not save. Check your address and token. For HTTP on another computer, use HTTPS or confirm unencrypted HTTP.",
			);
			return;
		}
		token.value = "";
		confirmation.checked = false;
	}

	protected async disconnect() {
		if (this.busy()) return;
		this.busy.set(true);
		this.error.set("");
		this.result.set("");
		const saved = await this.feed.disconnect();
		this.busy.set(false);
		if (!saved)
			this.error.set("Could not save. Check your entries or connection.");
	}

	private takeResult() {
		const query = new URLSearchParams(window.location.search);
		const outcome = query.get("ha");
		if (outcome === null) return "";
		query.delete("ha");
		const search = query.size ? `?${query}` : "";
		history.replaceState(
			history.state,
			"",
			`${window.location.pathname}${search}${window.location.hash}`,
		);
		return results[outcome] ?? "";
	}
}
