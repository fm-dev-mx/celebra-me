#!/usr/bin/env node
/**
 * PII guardrail for static content collections.
 *
 * Real client data must live in the database (intake -> draft -> publish), never in
 * `src/invitations/demos/**`. The guard fails closed: a required content root that is missing or
 * holds no JSON files is an error, so a moved or restructured collection cannot turn it into a no-op.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');

// Demo showroom collection, loaded recursively (`src/invitations/demos/<slug>/content.json`).
const CONTENT_ROOT = path.join('src', 'invitations', 'demos');
// Demo-owned visual profiles carry this prefix; any other profile id belongs to a real client.
const DEMO_PROFILE_PREFIX = 'demo-';

function toRepoPath(absolutePath) {
	return path.relative(PROJECT_ROOT, absolutePath).split(path.sep).join('/');
}

function listJsonFiles(dirPath) {
	return fs
		.readdirSync(dirPath, { withFileTypes: true })
		.sort((a, b) => a.name.localeCompare(b.name))
		.flatMap((entry) => {
			const target = path.join(dirPath, entry.name);
			if (entry.isDirectory()) return listJsonFiles(target);
			return entry.isFile() && entry.name.endsWith('.json') ? [target] : [];
		});
}

const errors = [];
let checkedFiles = 0;

const dirPath = path.join(PROJECT_ROOT, CONTENT_ROOT);
const repoDir = toRepoPath(dirPath);
const files = fs.existsSync(dirPath) ? listJsonFiles(dirPath) : null;

if (files === null) {
	errors.push(
		`${repoDir} is missing. Update CONTENT_ROOT if the collection moved; ` +
			`the guard must not pass without validating content.`,
	);
} else if (files.length === 0) {
	errors.push(
		`${repoDir} contains no JSON files. Update CONTENT_ROOT if the collection moved; ` +
			`the guard must not pass without validating content.`,
	);
}

for (const file of files ?? []) {
	checkedFiles++;
	const repoFile = toRepoPath(file);
	let parsed;
	try {
		parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
	} catch (error) {
		errors.push(`${repoFile} is not valid JSON and cannot be verified (${error.message}).`);
		continue;
	}
	if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
		errors.push(`${repoFile} is not a JSON object and cannot be verified.`);
		continue;
	}

	if (parsed.isDemo !== true) {
		errors.push(
			`${repoFile} is not marked isDemo=true. ` +
				`Real client data must not live in content collections. ` +
				`Use the intake pipeline (intake -> draft -> publish -> DB).`,
		);
	}

	const profileId = parsed.visualProfileId;
	if (typeof profileId === 'string' && !profileId.startsWith(DEMO_PROFILE_PREFIX)) {
		errors.push(
			`${repoFile} uses client visual profile "${profileId}". A client profile is a ` +
				`delivered artifact and must not style a demo; use a demo-owned profile ` +
				`("${DEMO_PROFILE_PREFIX}*").`,
		);
	}
}

// Demo photographs must not be byte copies of client photographs. Owner-approved reuse is listed
// by client asset folder; see "Photographs shared with demos" in docs/core/sensitive-data-guide.md.
const EVENT_ASSET_ROOT = path.join(PROJECT_ROOT, 'src', 'assets', 'images', 'events');
const CLIENT_ASSET_ROOTS = [
	EVENT_ASSET_ROOT,
	path.join(PROJECT_ROOT, 'src', 'assets', 'invitations'),
	path.join(PROJECT_ROOT, 'src', 'invitations', 'clients'),
];
// QA invitations are built from Celebra-me demo photographs, never from a client's. Their slugs
// come from the single QA source; this guard reads it as text so it runs without a TS loader.
function readQaInvitationSlugs() {
	const file = path.join(PROJECT_ROOT, 'src', 'lib', 'invitation', 'qa-invitations.ts');
	if (!fs.existsSync(file)) return [];
	const list = /QA_INVITATIONS[^=]*=\s*\[([\s\S]*?)\];/.exec(fs.readFileSync(file, 'utf8'));
	return list ? [...list[1].matchAll(/slug:\s*'([^']+)'/g)].map((match) => match[1]) : [];
}
const APPROVED_SHARED_CLIENT_FOLDERS = new Set(readQaInvitationSlugs());
const IMAGE_EXTENSIONS = new Set(['.webp', '.jpg', '.jpeg', '.png', '.avif']);

function listImages(dirPath) {
	if (!fs.existsSync(dirPath)) return [];
	return fs.readdirSync(dirPath, { withFileTypes: true }).flatMap((entry) => {
		const target = path.join(dirPath, entry.name);
		if (entry.isDirectory()) return listImages(target);
		return IMAGE_EXTENSIONS.has(path.extname(entry.name).toLowerCase()) ? [target] : [];
	});
}

function listFolders(dirPath) {
	if (!fs.existsSync(dirPath)) return [];
	return fs
		.readdirSync(dirPath, { withFileTypes: true })
		.filter((entry) => entry.isDirectory())
		.map((entry) => entry.name);
}

const digest = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const demoImagesByDigest = new Map();
const demoImageFolders = [
	...listFolders(EVENT_ASSET_ROOT)
		.filter((name) => name.startsWith(DEMO_PROFILE_PREFIX))
		.map((name) => path.join(EVENT_ASSET_ROOT, name)),
	// Demo invitation folders keep their images next to the content.
	...listFolders(dirPath).map((name) => path.join(dirPath, name)),
];
for (const folder of demoImageFolders) {
	for (const image of listImages(folder)) {
		demoImagesByDigest.set(digest(image), toRepoPath(image));
	}
}

for (const root of CLIENT_ASSET_ROOTS) {
	for (const folder of listFolders(root).filter(
		(name) => !name.startsWith(DEMO_PROFILE_PREFIX),
	)) {
		if (APPROVED_SHARED_CLIENT_FOLDERS.has(folder)) continue;
		const clientImages = listImages(path.join(root, folder)).map((image) => ({
			label: toRepoPath(image),
			digests: [digest(image)],
		}));
		// Frozen invitations keep only a media manifest; their photographs live in R2.
		const manifestFile = path.join(root, folder, 'media-manifest.json');
		if (fs.existsSync(manifestFile)) {
			for (const entry of JSON.parse(fs.readFileSync(manifestFile, 'utf8')).assets) {
				clientImages.push({
					label: `${toRepoPath(manifestFile)} (${entry.relativePath})`,
					digests: [entry.originalSha256, entry.sha256],
				});
			}
		}
		for (const image of clientImages) {
			const demoImage = image.digests
				.map((value) => demoImagesByDigest.get(value))
				.find(Boolean);
			if (demoImage) {
				errors.push(
					`${demoImage} is a byte copy of client photograph ${image.label}. ` +
						`Demos use fictitious or owner-approved images only.`,
				);
			}
		}
	}
}

if (errors.length > 0) {
	for (const error of errors) console.error(`[PII] ${error}`);
	process.exit(1);
}

console.log(`PII guardrail: checked ${checkedFiles} content files; all are demo fixtures.`);
