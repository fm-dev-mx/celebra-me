import {
	MEMORIES_CHALLENGE_MEDALS,
	buildMemoriesChallenges,
	describeMemoriesChallengeProgress,
	resolveMemoriesChallengeListKey,
} from '@/lib/memories/challenges';
import { EVENT_TYPES } from '@/lib/theme/theme-contract';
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
		[0, null, 'bronce'],
		[1, null, 'bronce'],
		[2, 'bronce', 'plata'],
		[5, 'plata', 'oro'],
		[10, 'oro', null],
		[12, 'oro', null],
	])('with %i done, the medal is %s and the next is %s', (done, medal, next) => {
		const progress = describeMemoriesChallengeProgress(done, 10);
		expect(progress.medal?.id ?? null).toBe(medal);
		expect(progress.next?.id ?? null).toBe(next);
		expect(progress.done).toBe(Math.min(done, 10));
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
});
