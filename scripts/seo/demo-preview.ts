import sharp from 'sharp';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { DEMO_PREVIEW_HEIGHT, DEMO_PREVIEW_WIDTH } from '../../src/lib/seo/demo-metadata';

interface DemoPreviewComposition {
	sourceKey?: string;
	/** Position within the available crop travel, from top (0) to bottom (1). */
	verticalPosition: number;
	/** Subject centre as a fraction of the source width; defaults to the centre. */
	focusX?: number;
	/** Magnification (>= 1) applied before cropping, to bring an off-centre subject into the middle. */
	zoom?: number;
}

// Social crops are independent of the hero's viewport and never change client invitations.
const compositions: Record<string, DemoPreviewComposition> = {
	'demo-graduacion-siguiente-capitulo': { sourceKey: 'heroDesktop', verticalPosition: 0.3 },
	'demo-bautizo-angelic-presence': {
		sourceKey: 'heroDesktop',
		verticalPosition: 0.3,
		focusX: 0.45,
		zoom: 1.4,
	},
	'demo-boda-anil': { sourceKey: 'heroDesktop', verticalPosition: 0.35, focusX: 0.72, zoom: 1.2 },
	'demo-brisa': { sourceKey: 'heroDesktop', verticalPosition: 0.45, focusX: 0.85, zoom: 1.3 },
	'demo-cumple-luxury-hacienda': {
		sourceKey: 'heroDesktop',
		verticalPosition: 0.6,
		focusX: 0.7,
		zoom: 1.2,
	},
	'demo-primera-comunion-angelic-presence': { verticalPosition: 0.42 },
	'demo-xv-celestial-blue': {
		sourceKey: 'heroDesktop',
		verticalPosition: 0.55,
		focusX: 0.72,
		zoom: 1.3,
	},
	'demo-xv-editorial': { verticalPosition: 0.45 },
	'demo-xv-serenata': {
		sourceKey: 'gallery05',
		verticalPosition: 0.3,
		focusX: 0.7,
		zoom: 1.15,
	},
	'demo-xv-joyero': { sourceKey: 'gallery02', verticalPosition: 0.04 },
	'demo-xv-enchanted-rose': {
		sourceKey: 'heroDesktop',
		verticalPosition: 0.1,
		focusX: 0.62,
		zoom: 1.25,
	},
};

export function getDemoPreviewComposition(slug: string): DemoPreviewComposition {
	return compositions[slug] ?? { verticalPosition: 0.5 };
}

/** Resolve a demo-only social source, falling back to its sharing image or hero. */
export async function resolveDemoPreviewSource(slug: string): Promise<string> {
	const folder = path.resolve('src/invitations/demos', slug);
	const content = JSON.parse(await readFile(path.join(folder, 'content.json'), 'utf8')) as {
		sharing?: { ogImage?: unknown };
		hero: { backgroundImage: unknown };
	};
	const key =
		getDemoPreviewComposition(slug).sourceKey ??
		content.sharing?.ogImage ??
		content.hero.backgroundImage;
	if (typeof key !== 'string' || !/^[a-zA-Z0-9]+$/.test(key)) {
		throw new Error(`Demo ${slug} needs a local image key for its preview`);
	}
	const manifest = await readFile(path.join(folder, 'assets.ts'), 'utf8');
	const imported = manifest.match(new RegExp(`import ${key} from ['"](.+?)['"]`))?.[1];
	if (!imported?.startsWith('./assets/')) {
		throw new Error(`No local preview source found for ${slug}: ${key}`);
	}
	return path.resolve(folder, imported);
}

/** Fill the social card with a reviewed crop, including when the source needs enlargement. */
export async function renderDemoPreview(
	source: string | Buffer,
	{ verticalPosition = 0.5, focusX = 0.5, zoom = 1 }: Partial<DemoPreviewComposition> = {},
): Promise<Buffer> {
	if (!Number.isFinite(verticalPosition) || verticalPosition < 0 || verticalPosition > 1) {
		throw new Error('Demo preview vertical position must be between 0 and 1');
	}
	if (!Number.isFinite(focusX) || focusX < 0 || focusX > 1) {
		throw new Error('Demo preview focus must be between 0 and 1');
	}
	if (!Number.isFinite(zoom) || zoom < 1) {
		throw new Error('Demo preview zoom must be at least 1');
	}
	const { data, info } = await sharp(source).rotate().raw().toBuffer({ resolveWithObject: true });
	const ratio = DEMO_PREVIEW_WIDTH / DEMO_PREVIEW_HEIGHT;
	const fullWidth = Math.min(info.width, Math.round(info.height * ratio));
	const width = Math.max(1, Math.round(fullWidth / zoom));
	const height = Math.max(
		1,
		Math.round(Math.min(info.height, Math.round(info.width / ratio)) / zoom),
	);
	const left = Math.min(
		info.width - width,
		Math.max(0, Math.round(info.width * focusX - width / 2)),
	);
	return sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } })
		.extract({
			left,
			top: Math.round((info.height - height) * verticalPosition),
			width,
			height,
		})
		.resize(DEMO_PREVIEW_WIDTH, DEMO_PREVIEW_HEIGHT, { fit: 'cover' })
		.jpeg({ quality: 85 })
		.toBuffer();
}
