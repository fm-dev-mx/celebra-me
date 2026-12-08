import type { DoorEvent } from '@/lib/door/door.types';
import { QA_AGENT_HEADER } from '@/lib/server/qa-agent-guard';
import {
	assertQaAgentDoorCheckIn,
	assertQaAgentDoorUndo,
	assertQaAgentInviteWrite,
} from '@/lib/server/qa-agent-targets';

const mockFindGuestByInviteIdPublic = jest.fn();
const mockFindGuestById = jest.fn();
const mockFindEventByIdService = jest.fn();
const mockFindCheckInRow = jest.fn();

jest.mock('@/lib/rsvp/repositories/guest.repository', () => ({
	findGuestByInviteIdPublic: (...args: unknown[]) => mockFindGuestByInviteIdPublic(...args),
	findGuestById: (...args: unknown[]) => mockFindGuestById(...args),
}));
jest.mock('@/lib/rsvp/repositories/event.repository', () => ({
	findEventByIdService: (...args: unknown[]) => mockFindEventByIdService(...args),
}));
jest.mock('@/lib/door/door.repository', () => ({
	findCheckInRow: (...args: unknown[]) => mockFindCheckInRow(...args),
}));

// Literal kept in tests only: the QA marker must keep this slug or these writes are refused.
const QA_SLUG = 'prueba-celebra';
const QA_EVENT_ID = 'event-qa';
const CHECK_IN_ID = '0d5c2e0e-1111-4c4c-8888-123456789abc';

const qaDoor: DoorEvent = { eventId: QA_EVENT_ID, title: 'QA', slug: QA_SLUG, eventType: 'xv' };
const clientDoor: DoorEvent = {
	eventId: 'event-client',
	title: 'C',
	slug: 'cliente',
	eventType: 'xv',
};

const tagged = new Request('https://celebra-me.com/api/x', {
	method: 'POST',
	headers: { [QA_AGENT_HEADER]: '1' },
});
const untagged = new Request('https://celebra-me.com/api/x', { method: 'POST' });
const forbidden = expect.objectContaining({ status: 403, code: 'forbidden' });

beforeEach(() => {
	jest.clearAllMocks();
	mockFindEventByIdService.mockResolvedValue({ id: QA_EVENT_ID, slug: QA_SLUG });
	mockFindGuestByInviteIdPublic.mockResolvedValue({ eventId: QA_EVENT_ID, isTest: true });
	mockFindGuestById.mockResolvedValue({ eventId: QA_EVENT_ID, isTest: true });
	mockFindCheckInRow.mockResolvedValue({ id: CHECK_IN_ID, guest_invitation_id: 'guest-1' });
});

describe('QA agent handler checks', () => {
	it('lets a tagged guest-link RSVP through for an is_test guest of the QA event', async () => {
		await expect(assertQaAgentInviteWrite(tagged, 'inv-1')).resolves.toBeUndefined();
	});

	it('refuses a tagged RSVP for a real guest or a client event', async () => {
		mockFindGuestByInviteIdPublic.mockResolvedValueOnce({
			eventId: QA_EVENT_ID,
			isTest: false,
		});
		await expect(assertQaAgentInviteWrite(tagged, 'inv-1')).rejects.toEqual(forbidden);

		mockFindEventByIdService.mockResolvedValueOnce({ id: 'event-client', slug: 'cliente' });
		await expect(assertQaAgentInviteWrite(tagged, 'inv-1')).rejects.toEqual(forbidden);

		mockFindGuestByInviteIdPublic.mockResolvedValueOnce(null);
		await expect(assertQaAgentInviteWrite(tagged, 'missing')).rejects.toEqual(forbidden);
	});

	it('skips every lookup for untagged requests', async () => {
		await assertQaAgentInviteWrite(untagged, 'inv-1');
		await assertQaAgentDoorCheckIn(untagged, clientDoor, 'inv-1');
		await assertQaAgentDoorUndo(untagged, clientDoor, CHECK_IN_ID);
		expect(mockFindGuestByInviteIdPublic).not.toHaveBeenCalled();
		expect(mockFindCheckInRow).not.toHaveBeenCalled();
	});

	it('limits tagged door check-ins to is_test guests of a QA door', async () => {
		await expect(assertQaAgentDoorCheckIn(tagged, qaDoor, 'inv-1')).resolves.toBeUndefined();
		await expect(assertQaAgentDoorCheckIn(tagged, clientDoor, 'inv-1')).rejects.toEqual(
			forbidden,
		);
		mockFindGuestByInviteIdPublic.mockResolvedValueOnce({
			eventId: QA_EVENT_ID,
			isTest: false,
		});
		await expect(assertQaAgentDoorCheckIn(tagged, qaDoor, 'inv-1')).rejects.toEqual(forbidden);
		mockFindGuestByInviteIdPublic.mockResolvedValueOnce({ eventId: 'other', isTest: true });
		await expect(assertQaAgentDoorCheckIn(tagged, qaDoor, 'inv-1')).rejects.toEqual(forbidden);
	});

	it('limits tagged door undo to entries of is_test guests', async () => {
		await expect(assertQaAgentDoorUndo(tagged, qaDoor, CHECK_IN_ID)).resolves.toBeUndefined();
		await expect(assertQaAgentDoorUndo(tagged, qaDoor, 'not-a-uuid')).rejects.toEqual(
			forbidden,
		);
		mockFindGuestById.mockResolvedValueOnce({ eventId: QA_EVENT_ID, isTest: false });
		await expect(assertQaAgentDoorUndo(tagged, qaDoor, CHECK_IN_ID)).rejects.toEqual(forbidden);
		mockFindCheckInRow.mockResolvedValueOnce(null);
		await expect(assertQaAgentDoorUndo(tagged, qaDoor, CHECK_IN_ID)).rejects.toEqual(forbidden);
	});
});
