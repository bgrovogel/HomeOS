import { expect, test } from "./fixtures";

test("the preview preserves the browser origin for API writes", async ({
	baseURL,
	request,
}) => {
	// Arrange
	const path = "/api/v1/devices/connection";
	const data = { url: "http://homeassistant.test:8123", token: "" };
	const origin = new URL(path, baseURL).origin;

	// Act
	const sameSite = await request.put(path, {
		data,
		headers: { Origin: origin },
	});
	const otherSite = await request.put(path, {
		data,
		headers: { Origin: "https://untrusted.example.invalid" },
	});

	// Assert
	expect(
		sameSite.status(),
		"The UI request should reach token validation",
	).toBe(400);
	expect(
		otherSite.status(),
		"Another site should be rejected before validation",
	).toBe(403);
});
