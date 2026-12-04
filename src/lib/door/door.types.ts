export type DoorCheckInStatus = 'ok' | 'full' | 'over_capacity' | 'not_found';

export interface DoorEvent {
	eventId: string;
	title: string;
	slug: string;
	eventType: string;
}

export interface DoorGuest {
	inviteId: string;
	fullName: string;
	maxAllowedAttendees: number;
	checkedInCount: number;
	attendanceStatus: 'pending' | 'confirmed' | 'declined';
	attendeeCount: number;
	firstCheckedInAt: string | null;
	lastCheckedInAt: string | null;
}

export interface DoorStats {
	expectedPeople: number;
	checkedInPeople: number;
	guests: number;
}

export interface DoorAccessStatus {
	enabled: boolean;
	createdAt: string | null;
}

/** Raw jsonb returned by public.door_check_in. */
export interface DoorCheckInRpcResult {
	status: DoorCheckInStatus;
	fullName?: string;
	maxAllowedAttendees?: number;
	checkedInCount?: number;
	attendanceStatus?: DoorGuest['attendanceStatus'];
	attendeeCount?: number;
	firstCheckedInAt?: string | null;
	lastCheckedInAt?: string | null;
}

export type DoorCheckInResult =
	{ status: 'not_found' } | ({ status: 'ok' | 'full' | 'over_capacity' } & DoorGuest);
