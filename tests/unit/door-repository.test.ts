import {
	findDoorGuest,
	getEventDoorAccess,
	listDoorGuestRows,
	listDoorStatsRows,
} from '@/lib/door/door.repository';
import { supabaseRestRequest } from '@/lib/server/supabase';

jest.mock('@/lib/server/supabase', () => ({ supabaseRestRequest: jest.fn() }));

const request = jest.mocked(supabaseRestRequest);
const queryOf = (call: number) => request.mock.calls[call][0].pathWithQuery;
const rows = (count: number) => Array.from({ length: count }, (_, index) => ({ index }));

beforeEach(() => {
	request.mockReset();
});

describe.each([
	['listDoorGuestRows', listDoorGuestRows],
	['listDoorStatsRows', listDoorStatsRows],
] as const)('%s paging', (_name, list) => {
	it('reads past a full page until a short one', async () => {
		request.mockResolvedValueOnce(rows(1000)).mockResolvedValueOnce(rows(3));
		expect(await list('e1')).toHaveLength(1003);
		expect(request).toHaveBeenCalledTimes(2);
		expect(queryOf(0)).toContain('limit=1000&offset=0');
		expect(queryOf(1)).toContain('limit=1000&offset=1000');
		expect(queryOf(1)).toContain('event_id=eq.e1&deleted_at=is.null');
	});

	it('stops after one empty page', async () => {
		request.mockResolvedValue([]);
		expect(await list('e1')).toEqual([]);
		expect(request).toHaveBeenCalledTimes(1);
	});

	it('fails whole instead of returning half a list', async () => {
		request.mockResolvedValueOnce(rows(1000)).mockRejectedValueOnce(new Error('down'));
		await expect(list('e1')).rejects.toThrow('down');
	});
});

describe('door queries', () => {
	it('scopes a guest to the event, skips deleted ones and encodes the input', async () => {
		request.mockResolvedValue([]);
		expect(await findDoorGuest('e1', 'a&b')).toBeNull();
		expect(queryOf(0)).toContain('event_id=eq.e1&invite_id=eq.a%26b&deleted_at=is.null');
		request.mockResolvedValueOnce([]);
		await findDoorGuest('e1', 'k7q2', 'guest_code');
		expect(queryOf(1)).toContain('event_id=eq.e1&guest_code=eq.k7q2&deleted_at=is.null');
	});

	it('reports a creation date only while access is on', async () => {
		request.mockResolvedValueOnce([
			{ door_access_token_hash: null, door_access_created_at: 'old' },
		]);
		expect(await getEventDoorAccess('e1')).toEqual({ enabled: false, createdAt: null });
		request.mockResolvedValueOnce([
			{ door_access_token_hash: 'h', door_access_created_at: 'now' },
		]);
		expect(await getEventDoorAccess('e1')).toEqual({ enabled: true, createdAt: 'now' });
	});
});
