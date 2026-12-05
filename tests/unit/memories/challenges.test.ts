import {
	MEMORIES_CHALLENGE_MEDALS,
	buildMemoriesChallenges,
	describeMemoriesChallengeProgress,
	resolveMemoriesChallengeListKey,
} from '@/lib/memories/challenges';
import { EVENT_TYPES } from '@/lib/theme/theme-contract';
import { memoriesChallengeProgressLine } from '@/components/memories/MemoriesChallenges';
import { memoriesChallengesCopy as copy } from '@/lib/memories/copy';
import {
	canKeepMemoriesChallengeProgress,
	loadMemoriesChallengeProgress,
	memoriesChallengeStorageKey,
	saveMemoriesChallengeProgress,
} from '@/lib/memories/client/challenge-store';

describe('memories challenges', () => {
	it.each(EVENT_TYPES)('gives %s ten challenges with unique ids', (eventType) => {
		const challenges = buildMemoriesChallenges({ eventType, honoree: 'Naomi' });
		expect(challenges).toHaveLength(10);
		expect(new Set(challenges.map((challenge) => challenge.id)).size).toBe(10);
		for (const challenge of challenges) expect(challenge.text.trim()).not.toBe('');
	});

	it('picks the XV, wedding and baptism lists and the general one for every other type', () => {
		expect(resolveMemoriesChallengeListKey('xv')).toBe('xv');
		expect(resolveMemoriesChallengeListKey('boda')).toBe('boda');
		expect(resolveMemoriesChallengeListKey('bautizo')).toBe('bautizo');
		for (const eventType of [
			'cumple',
			'baby-shower',
			'primera-comunion',
			'graduacion',
		] as const) {
			expect(resolveMemoriesChallengeListKey(eventType)).toBe('general');
		}
		expect(resolveMemoriesChallengeListKey(null)).toBe('general');
		expect(resolveMemoriesChallengeListKey(undefined)).toBe('general');
		expect(resolveMemoriesChallengeListKey('quinceanera' as never)).toBe('general');
	});

	// Phones keep these ids: renaming one silently erases a guest's tick.
	it.each([
		[
			'xv',
			'mesa-selfie con-festejado decoracion caras-chistosas otra-mesa espontanea paso-baile pista-llena vals momento-especial',
		],
		[
			'boda',
			'mesa-selfie con-festejado decoracion anillos-ramo caras-chistosas otra-mesa espontanea buenos-deseos pista-llena primer-baile',
		],
		[
			'bautizo',
			'con-quienes-vino con-festejado padrinos detalles-bebe decoracion espontanea tierna grupo-grande buenos-deseos ceremonia',
		],
		[
			'cumple',
			'mesa-selfie con-festejado decoracion caras-chistosas otra-mesa espontanea grupo-grande buenos-deseos momento-alegre momento-especial',
		],
	] as const)('keeps the saved ids of the %s list', (eventType, ids) => {
		const built = buildMemoriesChallenges({ eventType, honoree: null });
		expect(built.map((challenge) => challenge.id).join(' ')).toBe(ids);
	});

	it('names «el festejado» for a missing or unknown type and an empty name', () => {
		for (const eventType of [null, undefined, 'otro' as never]) {
			const texts = buildMemoriesChallenges({ eventType, honoree: '' }).map((c) => c.text);
			expect(texts).toContain('Una foto con el festejado');
			expect(texts).toContain('Video corto con buenos deseos para el festejado');
		}
	});

	it('trims the honoree before naming them', () => {
		const texts = buildMemoriesChallenges({ eventType: 'bautizo', honoree: '  mateo  ' }).map(
			(challenge) => challenge.text,
		);
		expect(texts).toContain('Una foto con mateo');
		expect(texts).toContain('Mateo con sus padrinos');
	});

	it('names the honoree from the invitation', () => {
		const texts = buildMemoriesChallenges({ eventType: 'xv', honoree: 'Naomi Alina' }).map(
			(challenge) => challenge.text,
		);
		expect(texts).toContain('Una foto con Naomi Alina');
		expect(texts).toContain('El vals');
	});

	it('falls back to a neutral word when the invitation gives no name', () => {
		const xv = buildMemoriesChallenges({ eventType: 'xv', honoree: null });
		const wedding = buildMemoriesChallenges({ eventType: 'boda', honoree: '  ' });
		const baptism = buildMemoriesChallenges({ eventType: 'bautizo', honoree: null });
		expect(xv.map((c) => c.text)).toContain('Una foto con la quinceañera');
		expect(wedding.map((c) => c.text)).toContain('Una foto con los novios');
		expect(baptism.map((c) => c.text)).toContain('El bebé con sus padrinos');
	});

	it('keeps the moments some events skip at the end, after the Plata goal', () => {
		const plata = MEMORIES_CHALLENGE_MEDALS.find((medal) => medal.id === 'plata')!;
		const xvIds = buildMemoriesChallenges({ eventType: 'xv', honoree: null }).map((c) => c.id);
		const weddingIds = buildMemoriesChallenges({ eventType: 'boda', honoree: null }).map(
			(c) => c.id,
		);
		expect(xvIds.indexOf('vals')).toBeGreaterThanOrEqual(plata.goal);
		expect(weddingIds.indexOf('primer-baile')).toBeGreaterThanOrEqual(plata.goal);
	});

	it.each([
		[-1, null, 'bronce'],
		[0, null, 'bronce'],
		[1, null, 'bronce'],
		[2, 'bronce', 'plata'],
		[4, 'bronce', 'plata'],
		[5, 'plata', 'oro'],
		[9, 'plata', 'oro'],
		[10, 'oro', null],
		[12, 'oro', null],
	])('with %i done, the medal is %s and the next is %s', (done, medal, next) => {
		const progress = describeMemoriesChallengeProgress(done, 10);
		expect(progress.medal?.id ?? null).toBe(medal);
		expect(progress.next?.id ?? null).toBe(next);
		expect(progress.done).toBe(Math.max(0, Math.min(done, 10)));
	});

	it('offers only the medals a shorter list can reach', () => {
		expect(describeMemoriesChallengeProgress(4, 4)).toMatchObject({
			medal: { id: 'bronce' },
			next: null,
		});
		expect(describeMemoriesChallengeProgress(0, 0)).toMatchObject({ medal: null, next: null });
	});

	it('counts toward the next medal and says «all done» only at ten', () => {
		expect(memoriesChallengeProgressLine(1, 10)).toBe(copy.toNext(1, 2, 'Bronce'));
		expect(memoriesChallengeProgressLine(9, 10)).toBe(copy.toNext(9, 10, 'Oro'));
		expect(memoriesChallengeProgressLine(10, 10)).toBe(copy.allDone(10));
	});

	it('speaks of one missing challenge in singular', () => {
		expect(copy.summaryNext(1, 'Plata')).toBe('Le falta 1 para Plata.');
		expect(copy.summaryNext(3, 'Oro')).toBe('Le faltan 3 para Oro.');
	});
});

describe('memories challenge store', () => {
	const ids = ['a', 'b', 'c'];

	function memoryStorage() {
		const data = new Map<string, string>();
		return {
			getItem: (key: string) => data.get(key) ?? null,
			setItem: (key: string, value: string) => void data.set(key, value),
			removeItem: (key: string) => void data.delete(key),
		};
	}

	it('saves and loads progress per space, in list order', () => {
		const storage = memoryStorage();
		expect(saveMemoriesChallengeProgress('naomi-huerta', ['c', 'a'], storage)).toBe(true);
		expect(loadMemoriesChallengeProgress('naomi-huerta', ids, storage)).toEqual(['a', 'c']);
		expect(loadMemoriesChallengeProgress('otra-fiesta', ids, storage)).toEqual([]);
	});

	it('drops ids the list no longer has and ignores damaged data', () => {
		const storage = memoryStorage();
		storage.setItem(memoriesChallengeStorageKey('s'), JSON.stringify(['a', 'retired', 3]));
		expect(loadMemoriesChallengeProgress('s', ids, storage)).toEqual(['a']);
		storage.setItem(memoriesChallengeStorageKey('s'), '{not json');
		expect(loadMemoriesChallengeProgress('s', ids, storage)).toEqual([]);
		storage.setItem(memoriesChallengeStorageKey('s'), '{"a":true}');
		expect(loadMemoriesChallengeProgress('s', ids, storage)).toEqual([]);
	});

	it('works without storage and when the browser blocks it', () => {
		const blocked = {
			getItem: () => {
				throw new DOMException('blocked', 'SecurityError');
			},
			setItem: () => {
				throw new DOMException('quota', 'QuotaExceededError');
			},
			removeItem: () => undefined,
		};
		expect(loadMemoriesChallengeProgress('s', ids, null)).toEqual([]);
		expect(saveMemoriesChallengeProgress('s', ['a'], null)).toBe(false);
		expect(loadMemoriesChallengeProgress('s', ids, blocked)).toEqual([]);
		expect(saveMemoriesChallengeProgress('s', ['a'], blocked)).toBe(false);
		expect(canKeepMemoriesChallengeProgress(null)).toBe(false);
		expect(canKeepMemoriesChallengeProgress(blocked)).toBe(false);
		expect(canKeepMemoriesChallengeProgress(memoryStorage())).toBe(true);
	});

	it.each(['null', '7', '"a"', 'true', '[]', ''])(
		'reads the stored value %p as nothing',
		(raw) => {
			const storage = memoryStorage();
			storage.setItem(memoriesChallengeStorageKey('s'), raw);
			expect(loadMemoriesChallengeProgress('s', ids, storage)).toEqual([]);
		},
	);

	it('counts a repeated saved id once', () => {
		const storage = memoryStorage();
		storage.setItem(memoriesChallengeStorageKey('s'), JSON.stringify(['b', 'b', null, {}]));
		expect(loadMemoriesChallengeProgress('s', ids, storage)).toEqual(['b']);
	});

	it('keeps the last saved progress when a later save runs out of quota', () => {
		const storage = memoryStorage();
		saveMemoriesChallengeProgress('s', ['a'], storage);
		const full = {
			...storage,
			setItem: () => {
				throw new DOMException('quota', 'QuotaExceededError');
			},
		};
		expect(saveMemoriesChallengeProgress('s', ['a', 'b'], full)).toBe(false);
		expect(loadMemoriesChallengeProgress('s', ids, full)).toEqual(['a']);
	});

	it('leaves nothing behind after probing the storage', () => {
		const storage = memoryStorage();
		const removed = jest.spyOn(storage, 'removeItem');
		const written = jest.spyOn(storage, 'setItem');
		canKeepMemoriesChallengeProgress(storage);
		expect(removed).toHaveBeenCalledWith(written.mock.calls[0][0]);
	});

	it('survives a browser that throws on reaching localStorage at all', () => {
		const original = Object.getOwnPropertyDescriptor(globalThis, 'window');
		Object.defineProperty(globalThis, 'window', {
			configurable: true,
			value: {
				get localStorage(): Storage {
					throw new DOMException('blocked', 'SecurityError');
				},
			},
		});
		try {
			expect(loadMemoriesChallengeProgress('s', ids)).toEqual([]);
			expect(saveMemoriesChallengeProgress('s', ['a'])).toBe(false);
			expect(canKeepMemoriesChallengeProgress()).toBe(false);
		} finally {
			if (original) Object.defineProperty(globalThis, 'window', original);
			else delete (globalThis as { window?: unknown }).window;
		}
	});
});
