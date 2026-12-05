import { buildDoorPassQrPath, buildDoorPassUrl } from '@/lib/door/door-pass-qr';
import { isDoorCheckInAvailable } from '@/lib/door/door-availability';
import { resolveInvitationContent } from '@/lib/invitation/content-resolver';
import { findEventById } from '@/lib/rsvp/repositories/event.repository';
import { parseDoorQrPayload } from '@/components/door/door-client';

jest.mock('@/lib/invitation/content-resolver', () => ({ resolveInvitationContent: jest.fn() }));
jest.mock('@/lib/rsvp/repositories/event.repository', () => ({ findEventById: jest.fn() }));

const findEvent = jest.mocked(findEventById);
const content = jest.mocked(resolveInvitationContent);
const INVITE = '11111111-1111-4111-8111-111111111111';

const withCheckInQr = (checkInQr: boolean | undefined) =>
	({
		viewModel: { sections: { rsvp: { personalizedAccess: { checkInQr } } } },
	}) as never;

beforeEach(() => {
	jest.resetAllMocks();
});

describe('pass QR', () => {
	it('builds a URL the door scanner reads back', () => {
		const url = buildDoorPassUrl('https://celebra-me.com/', INVITE);
		expect(url).toBe(`https://celebra-me.com/puerta/p/${INVITE}`);
		expect(parseDoorQrPayload(url)).toBe(INVITE);
	});

	it('draws the same modules every time', () => {
		const qr = buildDoorPassQrPath('https://celebra-me.com/x');
		expect(qr.size).toBeGreaterThanOrEqual(21);
		expect(qr.path.startsWith('M0 0h1v1h-1z')).toBe(true);
		expect(buildDoorPassQrPath('https://celebra-me.com/x')).toEqual(qr);
	});
});

describe('door check-in availability', () => {
	beforeEach(() => {
		findEvent.mockResolvedValue({ slug: 'naomi', eventType: 'xv' } as never);
	});

	it('is on only when the passes print the door QR', async () => {
		content.mockResolvedValue(withCheckInQr(true));
		expect(await isDoorCheckInAvailable('e1', 't')).toBe(true);
		content.mockResolvedValue(withCheckInQr(undefined));
		expect(await isDoorCheckInAvailable('e1', 't')).toBe(false);
	});

	it('is off without published content', async () => {
		content.mockRejectedValue(new Error('not published'));
		expect(await isDoorCheckInAvailable('e1', 't')).toBe(false);
	});

	it('is off for an event the host cannot see', async () => {
		findEvent.mockResolvedValue(null);
		expect(await isDoorCheckInAvailable('e1', 't')).toBe(false);
		expect(content).not.toHaveBeenCalled();
	});
});
