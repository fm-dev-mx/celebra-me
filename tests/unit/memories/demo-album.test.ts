/**
 * @jest-environment jsdom
 */
import fs from 'node:fs';
import { webcrypto } from 'node:crypto';
import { getCollection } from 'astro:content';
import { createElement } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import MemoriesCapture from '@/components/memories/MemoriesCapture';
import { memoriesCaptureCopy, memoriesDemoCaptureCopy } from '@/lib/memories/copy';
import { eventContentSchema } from '@/lib/schemas/content/base-event.schema';
import { resolveDemoMemorySpace } from '@/lib/memories/server/demo-space';
import { createMemoriesDemoClient } from '@/lib/memories/client/demo-api';
import {
	uploadMemoriesFile,
	createMemoriesUploadAttempt,
} from '@/lib/memories/client/upload-pipeline';
import { MEMORIES_LIMIT_PROFILES } from '@/lib/memories/contract/limits';
import { resolveMemoriesWindowState } from '@/lib/memories/contract/catalog';
import { listDemoInvitationFiles } from '../../../scripts/shared/demo-invitation-files.ts';

jest.mock('@/lib/assets/asset-registry', () => ({
	...jest.requireActual<typeof import('@/lib/assets/asset-registry')>(
		'@/lib/assets/asset-registry',
	),
	getEventAsset: jest.fn(() => ({ src: '/a.webp', width: 1, height: 1, format: 'webp' })),
}));

jest.mock('@/lib/memories/client/media-prep', () => ({
	...jest.requireActual<typeof import('@/lib/memories/client/media-prep')>(
		'@/lib/memories/client/media-prep',
	),
	calculateFileSha256Hex: jest.fn(async () => 'ab'.repeat(32)),
}));

Object.defineProperty(globalThis, 'crypto', { configurable: true, value: webcrypto });

const demos = listDemoInvitationFiles().map(({ slug, eventType, contentPath }) => ({
	slug,
	id: `${eventType}/${slug}`,
	data: eventContentSchema.parse(JSON.parse(fs.readFileSync(contentPath, 'utf8'))),
}));

beforeEach(() => {
	(getCollection as jest.Mock).mockResolvedValue(demos);
});

describe('demo album space', () => {
	const withAlbum = demos.filter(
		(demo) => demo.data.sectionOrder?.includes('memories') || demo.data.thankYou?.memoriesLink,
	);

	it('covers the demos that show the upload button, in its section or in the farewell', () => {
		expect(withAlbum.map((demo) => demo.slug)).toEqual(
			expect.arrayContaining(['demo-xv-celestial-blue', 'demo-xv-joyero']),
		);
	});

	it.each(withAlbum.map((demo) => demo.slug))('opens an album for %s', async (slug) => {
		const demo = await resolveDemoMemorySpace(slug);

		expect(demo?.space).toMatchObject({
			publicSlug: slug,
			...MEMORIES_LIMIT_PROFILES.extended,
		});
		expect(resolveMemoriesWindowState(demo!.space, new Date())).toBe('open');
		expect(demo?.identity.names).toBeTruthy();
	});

	it.each(['demo-unknown', 'victoria-y-roberto', 'Not A Slug', undefined])(
		'leaves %s to the stored spaces',
		async (slug) => {
			await expect(resolveDemoMemorySpace(slug)).resolves.toBeNull();
		},
	);
});

describe('demo album client', () => {
	let fetchSpy: jest.Mock;

	beforeEach(() => {
		fetchSpy = jest.fn();
		globalThis.fetch = fetchSpy as typeof fetch;
		URL.createObjectURL = jest.fn(() => 'blob:photo');
		URL.revokeObjectURL = jest.fn();
	});

	it('keeps an upload in the page without any request', async () => {
		const { api, putFile } = createMemoriesDemoClient();
		await api.createSession('Tía Ana');
		const file = new File(['photo'], 'foto.jpg', { type: 'image/jpeg' });

		const result = await uploadMemoriesFile(createMemoriesUploadAttempt(file, 'Brindis'), {
			api,
			putFile,
			optimizeImage: async (picked) => picked,
			createThumbnail: async () => null,
		});

		expect(result).toMatchObject({ status: 'accepted', captionSaved: true });
		const { items, quota } = await api.listItems();
		expect(items).toMatchObject([{ caption: 'Brindis', status: 'accepted' }]);
		expect(quota.files).toMatchObject({ used: 1, limit: 30 });
		expect(api.itemMediaUrl(result.itemId)).toBe('blob:photo');
		expect(fetchSpy).not.toHaveBeenCalled();

		await api.deleteItem(result.itemId);
		expect((await api.listItems()).items).toEqual([]);
		expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:photo');
	});

	it('stops at the per-guest file limit', async () => {
		const { api } = createMemoriesDemoClient();
		const input = {
			mimeType: 'image/jpeg',
			sizeBytes: 1,
			checksumSha256: 'ab',
			durationSeconds: undefined,
			clientRequestId: 'r',
		};
		for (let index = 0; index < 30; index += 1) await api.reserve(input);

		await expect(api.reserve(input)).rejects.toMatchObject({ code: 'limit_reached' });
	});
});

describe('demo album page island', () => {
	it('lets a visitor in without calling the event API', async () => {
		const fetchSpy = jest.fn();
		globalThis.fetch = fetchSpy as typeof fetch;
		const demo = await resolveDemoMemorySpace('demo-xv-celestial-blue');

		render(
			createElement(MemoriesCapture, {
				demo: true,
				maxSessionVideos: demo!.space.maxSessionVideos,
				space: { ...demo!.space, windowState: 'open' },
			}),
		);
		fireEvent.change(screen.getByLabelText(memoriesCaptureCopy.displayNameLabel), {
			target: { value: 'Tía Ana' },
		});
		fireEvent.click(screen.getByRole('button', { name: memoriesCaptureCopy.continueLabel }));

		expect(await screen.findByText(/Paso 2 de 3/)).toBeTruthy();
		fireEvent.click(screen.getByText('Consejos y formatos'));
		expect(document.body.textContent).toContain(memoriesDemoCaptureCopy.privacyHint);
		expect(document.body.textContent).not.toContain(memoriesCaptureCopy.privacyHint);
		expect(fetchSpy).not.toHaveBeenCalled();
	});
});
