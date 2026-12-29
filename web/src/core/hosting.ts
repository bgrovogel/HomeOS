import { InjectionToken, type WritableSignal } from "@angular/core";
import * as v from "valibot";

const capabilities = v.pipe(
	v.strictObject({
		profile: v.picklist(["Development", "Local", "Hybrid", "Cloud"]),
		calendar: v.boolean(),
		cameraPilot: v.optional(v.boolean(), false),
		owners: v.optional(v.array(v.pipe(v.string(), v.nonEmpty())), []),
	}),
	v.check((value) => value.calendar === (value.profile !== "Cloud")),
);
export const hosting = new InjectionToken<v.InferOutput<
	typeof capabilities
> | null>("HomeOS host");

export const profileOwners = new InjectionToken<WritableSignal<string[]>>(
	"Household profile owners",
);

/** Reads what the hub offers, or "unpaired" when it refuses this browser. */
export async function readHosting() {
	try {
		const response = await fetch("/api/v1/capabilities", {
			cache: "no-store",
			signal: AbortSignal.timeout(5000),
		});
		if (response.status === 401) return "unpaired" as const;
		if (response.ok) return v.parse(capabilities, await response.json());
	} catch {
		/* Keep the calendar hidden when host configuration is unavailable. */
	}
	return null;
}
