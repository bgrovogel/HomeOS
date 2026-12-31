import { type DestroyRef, Injectable, signal } from "@angular/core";
import * as v from "valibot";
import {
	type DeviceSnapshot,
	migrateFavorites,
	parseSnapshot,
	readFavorites,
	toggleFavorite,
} from "./device-model";

type DeviceShortcut = { query?: string; unavailableOnly?: boolean };

const endpoint = "/api/v1/devices";
const favoritesKey = "homeos.preview.deviceFavorites.v1";
const pollInterval = 10_000;
const signInShape = v.strictObject({ location: v.pipe(v.string(), v.url()) });

/** Shares Home Assistant status, entity summaries and browser favorites across device views. */
@Injectable({ providedIn: "root" })
export class DeviceFeed {
	/** The latest snapshot from HomeOS, or null before the first answer. */
	readonly snapshot = signal<DeviceSnapshot | null>(null);
	/** True when HomeOS itself could not be reached or answered badly. */
	readonly unreachable = signal(false);
	/** Device identifiers starred in this browser. */
	readonly favorites = signal<string[]>(this.readFavorites());
	private shortcut: DeviceShortcut = {};

	private watchers = 0;
	private timer: ReturnType<typeof setInterval> | undefined;
	private latest = 0;
	private readonly refreshVisible = () => {
		if (!document.hidden) void this.refresh();
	};

	/** Open Devices with a one-time filter from Settings or an Overview favorite. */
	openDevices(filter: DeviceShortcut) {
		this.shortcut = filter;
		window.location.hash = "devices";
	}

	/** Consume the filter so later visits open the entire inventory. */
	takeShortcut(): DeviceShortcut {
		const filter = this.shortcut;
		this.shortcut = {};
		return filter;
	}

	/** Polls every 10 seconds while at least one view is open. */
	watch(lifecycle: DestroyRef) {
		this.watchers += 1;
		if (this.watchers === 1) {
			void this.refresh();
			this.timer = setInterval(this.refreshVisible, pollInterval);
			window.addEventListener("online", this.refreshVisible);
			document.addEventListener("visibilitychange", this.refreshVisible);
		}
		lifecycle.onDestroy(() => {
			this.watchers -= 1;
			if (this.watchers === 0) {
				clearInterval(this.timer);
				window.removeEventListener("online", this.refreshVisible);
				document.removeEventListener("visibilitychange", this.refreshVisible);
			}
		});
	}

	/** Reads the current status and summaries from HomeOS. */
	async refresh() {
		const request = ++this.latest;
		try {
			const response = await fetch(endpoint, {
				cache: "no-store",
				signal: AbortSignal.timeout(5000),
			});
			if (!response.ok) throw new Error();
			const data: unknown = await response.json();
			if (request === this.latest) this.accept(data);
		} catch {
			if (request === this.latest) this.unreachable.set(true);
		}
	}

	/** Saves a manual link; the token goes only to HomeOS and is never kept in the page. */
	async connect(url: string, token: string, confirmUnencryptedHttp: boolean) {
		return this.send("PUT", `${endpoint}/connection`, {
			url,
			token,
			confirmUnencryptedHttp,
		});
	}

	/** Removes the saved Home Assistant link. */
	async disconnect() {
		return this.send("DELETE", `${endpoint}/connection`);
	}

	/** Asks HomeOS for the Home Assistant sign-in address, or null when it cannot start. */
	async beginAccountLink(url?: string) {
		try {
			const response = await fetch(`${endpoint}/account`, {
				method: "POST",
				signal: AbortSignal.timeout(5000),
				...(url === undefined
					? {}
					: {
							headers: { "Content-Type": "application/json" },
							body: JSON.stringify({ url }),
						}),
			});
			if (!response.ok) return null;
			return v.parse(signInShape, await response.json()).location;
		} catch {
			return null;
		}
	}

	/** Stars or unstars one entity in this browser. */
	toggleFavorite(key: string) {
		this.favorites.update((favorites) => toggleFavorite(favorites, key));
		this.saveFavorites();
	}

	private saveFavorites() {
		try {
			localStorage.setItem(favoritesKey, JSON.stringify(this.favorites()));
		} catch {
			/* Favorites stay for this page when browser storage is blocked. */
		}
	}

	private async send(method: string, path: string, body?: unknown) {
		try {
			const request: RequestInit = {
				method,
				signal: AbortSignal.timeout(20_000),
			};
			if (body !== undefined) {
				request.headers = { "Content-Type": "application/json" };
				request.body = JSON.stringify(body);
			}
			const response = await fetch(path, request);
			if (!response.ok) return false;
			this.accept(await response.json());
			return true;
		} catch {
			return false;
		}
	}

	private accept(data: unknown) {
		const snapshot = parseSnapshot(data);
		this.latest++;
		this.snapshot.set(snapshot);
		this.unreachable.set(false);
		const moved = migrateFavorites(this.favorites(), snapshot.entities);
		if (moved !== this.favorites()) {
			this.favorites.set(moved);
			this.saveFavorites();
		}
	}

	private readFavorites() {
		try {
			return readFavorites(localStorage.getItem(favoritesKey));
		} catch {
			return [];
		}
	}
}
