const frameTypes: Readonly<Record<number, string>> = {
	1: "image/jpeg",
	2: "image/png",
};
const maxFrameLength = 4 * 1024 * 1024;

function frameReader(reader: ReadableStreamDefaultReader<Uint8Array>) {
	let pending: Uint8Array = new Uint8Array();
	let offset = 0;
	return async (length: number) => {
		const frame = new Uint8Array(length);
		let written = 0;
		while (written < length) {
			if (offset === pending.length) {
				const part = await reader.read();
				if (part.done) {
					if (written === 0) return undefined;
					throw new Error("Truncated camera frame.");
				}
				pending = part.value;
				offset = 0;
			}
			const count = Math.min(length - written, pending.length - offset);
			frame.set(pending.subarray(offset, offset + count), written);
			offset += count;
			written += count;
		}
		return frame;
	};
}

export async function readCameraImages(
	response: Response,
	show: (frame: Blob) => void,
) {
	if (
		!response.body ||
		response.headers.get("content-type") !== "application/octet-stream"
	) {
		throw new Error("Invalid camera image stream.");
	}
	const reader = response.body.getReader();
	const read = frameReader(reader);
	try {
		for (;;) {
			const header = await read(5);
			if (!header) return;
			const mime = frameTypes[header[0] ?? 0];
			const length = new DataView(header.buffer).getUint32(1);
			if (!mime || length === 0 || length > maxFrameLength) {
				throw new Error("Invalid camera frame.");
			}
			const bytes = await read(length);
			if (!bytes) throw new Error("Truncated camera frame.");
			show(new Blob([bytes], { type: mime }));
		}
	} finally {
		await reader.cancel().catch(() => undefined);
		reader.releaseLock();
	}
}
