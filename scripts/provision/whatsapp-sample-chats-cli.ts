/**
 * pnpm whatsapp:sample-chats [--photo=<file>] [--audio=<file>] [--video=<file>] [--apply]
 *
 * Replaces the made-up chats of the Preview WhatsApp inbox. Without --apply nothing is written.
 * With --photo, --audio or --video it prints the key each file must have in the private bucket.
 */
import { readFileSync } from 'node:fs';
import { extname } from 'node:path';
import { SAMPLE_CHATS_SCOPE, writeSampleChats, type SampleFile } from './whatsapp-sample-chats.ts';

const MIME_TYPES: Record<string, string> = {
	'.jpg': 'image/jpeg',
	'.png': 'image/png',
	'.mp3': 'audio/mpeg',
	'.ogg': 'audio/ogg',
	'.mp4': 'video/mp4',
};

function readSample(args: string[], option: string): SampleFile | undefined {
	const path = args.find((arg) => arg.startsWith(`${option}=`))?.slice(option.length + 1);
	if (!path) return undefined;
	const mimeType = MIME_TYPES[extname(path).toLowerCase()];
	if (!mimeType) throw new Error(`${option}: use a .jpg, .png, .mp3, .ogg or .mp4 file.`);
	return { bytes: readFileSync(path), mimeType };
}

try {
	const args = process.argv.slice(2).filter((arg) => arg !== '--');
	const unknown = args.find((arg) => !/^--(apply$|photo=|audio=|video=)/.test(arg));
	if (unknown) throw new Error(`Unknown option: ${unknown}`);
	const apply = args.includes('--apply');
	const result = writeSampleChats({
		apply,
		isInteractive: process.stdin.isTTY === true && !process.env.CI,
		files: {
			photo: readSample(args, '--photo'),
			audio: readSample(args, '--audio'),
			video: readSample(args, '--video'),
		},
	});
	console.log(`Sample chats: ${apply ? 'written' : 'nothing written (add --apply)'}`);
	console.log(`  target: ${result.target}`);
	for (const key of result.objectKeys) console.log(`  private bucket key: ${key}`);
	if (!apply) {
		const { slug, operation } = SAMPLE_CHATS_SCOPE;
		console.log(`  automation scope: CELEBRA_TASK_SCOPE=preview:${slug}:${operation}`);
	}
} catch (error) {
	console.error(error instanceof Error ? error.message : String(error));
	process.exitCode = 1;
}
