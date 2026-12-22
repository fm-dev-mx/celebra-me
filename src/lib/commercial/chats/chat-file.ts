/** Reads the text of the file a phone exports: the .txt itself or the .zip that holds it. */

/** Years of chat fit in a few megabytes; more than this is not a chat. */
const MAX_CHAT_TEXT_BYTES = 20 * 1024 * 1024;

const isChatText = (name: string) =>
	/^(_chat|chat de whatsapp .*|whatsapp chat .*)\.txt$/i.test(name);
const baseName = (path: string) => path.split('/').at(-1) ?? path;

async function unzipChat(file: Blob): Promise<string | null> {
	const { BlobReader, TextWriter, ZipReader } = await import('@zip.js/zip.js');
	const reader = new ZipReader(new BlobReader(file), { useWebWorkers: false });
	try {
		// Only the text is unpacked: audios and photos stay closed.
		const texts = (await reader.getEntries()).filter(
			(entry) => !entry.directory && /\.txt$/i.test(entry.filename),
		);
		const chat =
			texts.find((entry) => isChatText(baseName(entry.filename))) ??
			(texts.length === 1 ? texts[0] : undefined);
		if (!chat || chat.directory || chat.uncompressedSize > MAX_CHAT_TEXT_BYTES) return null;
		return await chat.getData(new TextWriter());
	} finally {
		await reader.close();
	}
}

/** The text of the chat, or null when the file does not hold one. Runs in the browser. */
export async function readChatFile(file: File): Promise<string | null> {
	try {
		if (/\.zip$/i.test(file.name)) return await unzipChat(file);
		if (!/\.txt$/i.test(file.name) || file.size > MAX_CHAT_TEXT_BYTES) return null;
		return await file.text();
	} catch {
		return null;
	}
}
