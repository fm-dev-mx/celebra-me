/** @jest-environment node */
import { buildReadyReplies } from '@/lib/whatsapp/ready-replies';
import { REPLY_MAX_LENGTH } from '@/lib/whatsapp/inbox-view';

const textOf = (id: string, now: Date) =>
	buildReadyReplies(now).find((reply) => reply.id === id)?.text ?? '';

describe('the ready replies', () => {
	it('say the price of the day, and the regular one once the promotion ends', () => {
		const during = textOf('precio', new Date('2027-01-15T18:00:00Z'));
		expect(during).toContain('*Invitación Completa*');
		expect(during).toContain('$999 MXN hasta el 31 de enero de 2027');
		expect(during).toContain('precio regular $2,299');
		expect(during).toContain('Sin anticipo');
		const after = textOf('precio', new Date('2027-03-01T18:00:00Z'));
		expect(after).toContain('cuesta $2,299 MXN');
		expect(after).not.toContain('promoción');
	});

	it('share one demo per event with its public address', () => {
		const now = new Date('2027-01-15T18:00:00Z');
		const links = Object.fromEntries(
			buildReadyReplies(now)
				.filter(({ id }) => id.startsWith('demo-'))
				.map(({ id, text }) => [id, text.match(/https:\/\/\S+/)?.[0]]),
		);
		expect(links).toEqual({
			'demo-xv': 'https://www.celebra-me.com/celestial',
			'demo-boda': 'https://www.celebra-me.com/brisa',
			'demo-bautizo': 'https://www.celebra-me.com/angelical',
			'demo-comunion': 'https://www.celebra-me.com/comunion-angelical',
			'demo-cumple': 'https://www.celebra-me.com/hacienda',
			'demo-graduacion': 'https://www.celebra-me.com/el-siguiente-capitulo',
		});
	});

	it('speak to the customer in «tú» and fit in one message', () => {
		for (const { text, label } of buildReadyReplies(new Date('2027-01-15T18:00:00Z'))) {
			expect(text.length).toBeLessThan(REPLY_MAX_LENGTH / 2);
			expect(text).not.toMatch(/\b(usted|su evento|le comparto)\b/i);
			expect(label.length).toBeLessThanOrEqual(16);
		}
	});
});
