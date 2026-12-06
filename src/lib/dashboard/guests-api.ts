import { dashboardApi, type ApiResult } from '@/lib/dashboard/api-client';
import { goToLoginAfterSessionEnded } from '@/lib/dashboard/session-ended';
import { isDebugMode } from '@/utils/debug';
import type {
	DashboardGuestItem,
	DashboardRsvpWindow,
} from '@/interfaces/dashboard/guest.interface';
import type { DashboardEventListResponse } from '@/interfaces/dashboard/admin.interface';
import type { DoorCheckInEntry, DoorVoidResult } from '@/lib/door/door.types';
import type {
	GuestsListResponse,
	BulkImportDTO,
	BulkImportResult,
	CreateGuestDTO,
	UpdateGuestDTO,
} from '@/lib/dashboard/dto/guests';
import type {
	ShareMessagesConfig,
	ReminderSettings,
} from '@/lib/rsvp/services/shared/share-message-defaults';

class DashboardApiError extends Error {
	status: number;
	code: string;
	details?: unknown;

	constructor(result: Extract<ApiResult<unknown>, { ok: false }>) {
		super(result.message);
		this.name = 'DashboardApiError';
		this.status = result.status;
		this.code = result.code;
		this.details = result.details;
	}
}

const DASHBOARD_DEBUG = isDebugMode();

/** Debug logs carry shapes, never guest rows. */
function summarizeDebugData(data: unknown): { count: number } | { keys: string[] } | null {
	if (Array.isArray(data)) return { count: data.length };
	if (data && typeof data === 'object') {
		const items = (data as { items?: unknown }).items;
		if (Array.isArray(items)) return { count: items.length };
		return { keys: Object.keys(data) };
	}
	return null;
}

class GuestsApi {
	private handleResponse<T>(result: ApiResult<T>, context: string): T {
		if (!result.ok) {
			if (DASHBOARD_DEBUG) {
				console.info('[dashboard][client][api:error]', {
					context,
					status: result.status,
					code: result.code,
					message: result.message,
					details: result.details,
				});
			}
			throw new DashboardApiError(result);
		}
		if (DASHBOARD_DEBUG) {
			console.info('[dashboard][client][api:ok]', {
				context,
				status: result.status,
				data: summarizeDebugData(result.data),
			});
		}
		return result.data;
	}

	async list(params: {
		eventId: string;
		search?: string;
		status?: string;
		delivery?: string;
	}): Promise<GuestsListResponse> {
		const query = new URLSearchParams({ eventId: params.eventId });
		if (params.search) query.set('search', params.search);
		if (params.status) query.set('status', params.status);
		if (params.delivery) query.set('delivery', params.delivery);

		const result = await dashboardApi.get<GuestsListResponse>(
			`/api/dashboard/guests?${query.toString()}`,
		);
		return this.handleResponse(result, 'guests.list');
	}

	async create(payload: CreateGuestDTO): Promise<DashboardGuestItem> {
		const result = await dashboardApi.post<{ item: DashboardGuestItem }>(
			'/api/dashboard/guests',
			payload,
		);
		return this.handleResponse(result, 'guests.create').item;
	}

	async update(guestId: string, payload: UpdateGuestDTO): Promise<DashboardGuestItem> {
		const result = await dashboardApi.patch<{ item: DashboardGuestItem }>(
			`/api/dashboard/guests/${encodeURIComponent(guestId)}`,
			payload,
		);
		return this.handleResponse(result, 'guests.update').item;
	}

	async delete(guestId: string): Promise<{ message: string }> {
		const result = await dashboardApi.delete<{ message: string }>(
			`/api/dashboard/guests/${encodeURIComponent(guestId)}`,
		);
		return this.handleResponse(result, 'guests.delete');
	}

	async markShared(guestId: string): Promise<DashboardGuestItem> {
		const result = await dashboardApi.post<{ item: DashboardGuestItem }>(
			`/api/dashboard/guests/${encodeURIComponent(guestId)}/mark-shared`,
		);
		return this.handleResponse(result, 'guests.markShared').item;
	}

	async revertShared(guestId: string): Promise<DashboardGuestItem> {
		const result = await dashboardApi.patch<{ item: DashboardGuestItem }>(
			`/api/dashboard/guests/${encodeURIComponent(guestId)}`,
			{ deliveryStatus: 'generated', firstSharedAt: null },
		);
		return this.handleResponse(result, 'guests.revertShared').item;
	}

	async bulkImport(payload: BulkImportDTO): Promise<BulkImportResult> {
		const result = await dashboardApi.post<{ data: BulkImportResult; message: string }>(
			'/api/dashboard/guests/bulk',
			payload,
		);
		return this.handleResponse(result, 'guests.bulkImport').data;
	}

	async listEvents(): Promise<DashboardEventListResponse> {
		let path = '/api/dashboard/events';
		if (DASHBOARD_DEBUG) {
			const params = new URLSearchParams({ debug: '1' });
			const slug = new URLSearchParams(window.location.search).get('slug');
			if (slug) params.set('slug', slug);
			path = `/api/dashboard/events?${params.toString()}`;
		}
		const result = await dashboardApi.get<DashboardEventListResponse>(path);
		return this.handleResponse(result, 'events.list');
	}

	/**
	 * Downloads the guest list as a CSV file.
	 * Uses raw fetch (blob response) because the shared fetchJSON helper
	 * only handles JSON payloads.
	 */
	async recordReminderSent(guestId: string): Promise<DashboardGuestItem> {
		const result = await dashboardApi.post<{ item: DashboardGuestItem }>(
			`/api/dashboard/guests/${encodeURIComponent(guestId)}/record-reminder`,
		);
		return this.handleResponse(result, 'guests.recordReminderSent').item;
	}

	async recordMemoriesReminderSent(guestId: string): Promise<DashboardGuestItem> {
		const result = await dashboardApi.post<{ item: DashboardGuestItem }>(
			`/api/dashboard/guests/${encodeURIComponent(guestId)}/record-memories-reminder`,
		);
		return this.handleResponse(result, 'guests.recordMemoriesReminderSent').item;
	}

	/** The door entries of a guest, newest first, voided ones included. */
	async listCheckIns(guestId: string): Promise<{
		entries: DoorCheckInEntry[];
		checkedInCount: number;
		maxAllowedAttendees: number;
	}> {
		const result = await dashboardApi.get<{
			entries: DoorCheckInEntry[];
			checkedInCount: number;
			maxAllowedAttendees: number;
		}>(`/api/dashboard/guests/${encodeURIComponent(guestId)}/check-ins`);
		return this.handleResponse(result, 'guests.listCheckIns');
	}

	/** Voids one door entry; the pass gets those places back. */
	async voidCheckIn(guestId: string, checkInId: string): Promise<DoorVoidResult> {
		const result = await dashboardApi.post<DoorVoidResult>(
			`/api/dashboard/guests/${encodeURIComponent(guestId)}/check-ins`,
			{ checkInId },
		);
		return this.handleResponse(result, 'guests.voidCheckIn');
	}

	async toggleBrandingRemoval(
		guestId: string,
		hideCelebraMeBranding: boolean,
	): Promise<DashboardGuestItem> {
		const result = await dashboardApi.post<{ item: DashboardGuestItem }>(
			`/api/dashboard/guests/${encodeURIComponent(guestId)}/toggle-branding`,
			{ hideCelebraMeBranding },
		);
		return this.handleResponse(result, 'guests.toggleBrandingRemoval').item;
	}

	async exportCsv(eventId: string): Promise<void> {
		const query = new URLSearchParams({ eventId });
		const response = await fetch(`/api/dashboard/guests/export.csv?${query.toString()}`);

		if (response.status === 401) {
			goToLoginAfterSessionEnded();
			throw new Error('Error al exportar CSV');
		}

		if (!response.ok) {
			throw new Error('Error al exportar CSV');
		}

		const blob = await response.blob();
		const url = window.URL.createObjectURL(blob);
		const anchor = document.createElement('a');
		anchor.href = url;
		anchor.download = `invitados-${eventId}.csv`;
		document.body.appendChild(anchor);
		anchor.click();
		window.URL.revokeObjectURL(url);
		document.body.removeChild(anchor);
	}

	async updateShareMessages(payload: {
		eventId: string;
		shareMessages: ShareMessagesConfig;
		reminderSettings?: ReminderSettings;
	}): Promise<{ shareMessages: ShareMessagesConfig; reminderSettings: ReminderSettings }> {
		const result = await dashboardApi.post<{
			shareMessages: ShareMessagesConfig;
			reminderSettings: ReminderSettings;
		}>('/api/dashboard/guests/share-messages', {
			eventId: payload.eventId,
			...payload.shareMessages,
			...(payload.reminderSettings ? { reminderSettings: payload.reminderSettings } : {}),
		});
		return this.handleResponse(result, 'guests.updateShareMessages');
	}

	/** Raw result: callers read the 409 `deadline_in_past` to ask the host to confirm. */
	updateRsvpDeadline(payload: {
		eventId: string;
		deadline: string | null;
		confirmPast?: boolean;
	}): Promise<ApiResult<DashboardRsvpWindow>> {
		return dashboardApi.post<DashboardRsvpWindow>(
			'/api/dashboard/guests/rsvp-deadline',
			payload,
		);
	}
}

export const guestsApi = new GuestsApi();
