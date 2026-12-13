const supported = new Set(["image/jpeg", "image/png", "image/webp"]);

export async function preparePortrait(file: File): Promise<string> {
	if (!supported.has(file.type) || file.size > 12 * 1024 * 1024) {
		throw new Error("Choose a JPEG, PNG or WebP under 12 MB.");
	}

	const bitmap = await createImageBitmap(file);
	try {
		const canvas = document.createElement("canvas");
		canvas.width = 160;
		canvas.height = 160;
		const context = canvas.getContext("2d");
		if (!context) throw new Error("Photo processing is unavailable.");
		const edge = Math.min(bitmap.width, bitmap.height);
		context.fillStyle = "#fff";
		context.fillRect(0, 0, canvas.width, canvas.height);
		context.drawImage(
			bitmap,
			(bitmap.width - edge) / 2,
			(bitmap.height - edge) / 2,
			edge,
			edge,
			0,
			0,
			canvas.width,
			canvas.height,
		);
		return canvas.toDataURL("image/jpeg", 0.8);
	} finally {
		bitmap.close();
	}
}
