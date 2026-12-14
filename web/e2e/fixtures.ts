import { test as base, expect } from "@playwright/test";

export { expect };

export const test = base.extend<{ previewPolicy: undefined }>({
	previewPolicy: [
		async ({ request }, use) => {
			const response = await request.get("/");
			expect(response.ok(), "The preview must serve its HTML entry point").toBe(
				true,
			);
			const policy = response.headers()["content-security-policy"] ?? "";
			expect(
				policy.split(";").map((directive) => directive.trim()),
				"The preview must allow framing only by its own origin",
			).toContain("frame-ancestors 'self'");
			await use(undefined);
		},
		{ auto: true },
	],
});
