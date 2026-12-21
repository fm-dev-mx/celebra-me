jest.mock('@/lib/tracking/meta-pixel-env', () => ({
	getPixelIdFromEnv: () => 'pixel-123',
	isPixelEnabledInEnv: () => true,
}));

import { createHash } from 'node:crypto';
import { META_PHONE_MATCH_STORAGE_KEY, saveConsent } from '@/lib/tracking/consent-client';
import { initMetaPixel, readMetaPhoneMatchKey } from '@/lib/tracking/meta-pixel';

const NOW = Date.UTC(2026, 9, 26, 12);
const PHONE_HASH = createHash('sha256').update('526561234567').digest('hex');

function seedStoredKey(value: { ph: string; expiresAt: number }): void {
	localStorage.setItem(META_PHONE_MATCH_STORAGE_KEY, JSON.stringify(value));
}

beforeEach(() => {
	localStorage.clear();
	jest.spyOn(global, 'fetch').mockResolvedValue(new Response(null, { status: 204 }));
});

afterEach(() => {
	jest.restoreAllMocks();
});

describe('Meta phone match key storage', () => {
	it('reads a stored hash while marketing consent holds and it has not expired', () => {
		saveConsent(true, true);
		seedStoredKey({ ph: PHONE_HASH, expiresAt: NOW + 1000 });
		expect(readMetaPhoneMatchKey(NOW)).toBe(PHONE_HASH);
	});

	it('deletes an expired hash when it is read', () => {
		saveConsent(true, true);
		seedStoredKey({ ph: PHONE_HASH, expiresAt: NOW + 1000 });
		expect(readMetaPhoneMatchKey(NOW + 1000)).toBeUndefined();
		expect(localStorage.getItem(META_PHONE_MATCH_STORAGE_KEY)).toBeNull();
	});

	it('deletes the hash when marketing consent is withdrawn', () => {
		saveConsent(true, true);
		seedStoredKey({ ph: PHONE_HASH, expiresAt: NOW + 1000 });
		saveConsent(true, false);
		expect(localStorage.getItem(META_PHONE_MATCH_STORAGE_KEY)).toBeNull();
	});

	it('ignores and deletes a stored value read without consent or in a bad shape', () => {
		seedStoredKey({ ph: PHONE_HASH, expiresAt: NOW + 1000 });
		expect(readMetaPhoneMatchKey(NOW)).toBeUndefined();
		expect(localStorage.getItem(META_PHONE_MATCH_STORAGE_KEY)).toBeNull();

		saveConsent(true, true);
		seedStoredKey({ ph: '6561234567', expiresAt: NOW + 1000 });
		expect(readMetaPhoneMatchKey(NOW)).toBeUndefined();
		expect(localStorage.getItem(META_PHONE_MATCH_STORAGE_KEY)).toBeNull();
	});
});

describe('Meta Pixel initialization', () => {
	it('sends the stored hashed phone as ph next to external_id', () => {
		saveConsent(true, true);
		localStorage.setItem('cm_visitor_id', 'visitor_123456');
		seedStoredKey({ ph: PHONE_HASH, expiresAt: Date.now() + 86_400_000 });
		document.body.dataset.trackingRouteClass = 'commercial';
		document.body.dataset.metaDeploy = 'production';

		initMetaPixel();
		const script = document.querySelector<HTMLScriptElement>('script[src*="fbevents.js"]');
		script?.onload?.(new Event('load'));

		expect(window.fbq.queue).toContainEqual(['set', 'autoConfig', false, 'pixel-123']);
		expect(window.fbq.queue).toContainEqual([
			'init',
			'pixel-123',
			{ country: 'mx', external_id: expect.stringMatching(/^[0-9a-f]{64}$/), ph: PHONE_HASH },
		]);
	});
});
