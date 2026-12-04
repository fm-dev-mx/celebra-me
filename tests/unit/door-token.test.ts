import { createHash } from 'node:crypto';
import { generateDoorToken, hashDoorToken, isWellFormedDoorToken } from '@/lib/door/door-token';

describe('door token', () => {
	it('generates 43-char base64url tokens that are unique', () => {
		const a = generateDoorToken();
		const b = generateDoorToken();
		expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
		expect(isWellFormedDoorToken(a)).toBe(true);
		expect(a).not.toBe(b);
	});

	it('hashes to the sha256 hex digest', async () => {
		const token = generateDoorToken();
		expect(await hashDoorToken(token)).toBe(createHash('sha256').update(token).digest('hex'));
	});

	it('rejects malformed tokens', () => {
		expect(isWellFormedDoorToken('')).toBe(false);
		expect(isWellFormedDoorToken('short')).toBe(false);
		expect(isWellFormedDoorToken(`${generateDoorToken()}!`)).toBe(false);
	});
});
