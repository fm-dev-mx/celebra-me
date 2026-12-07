type DoorCheckInStatus = 'ok' | 'full' | 'over_capacity' | 'not_found';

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
	/** Id of the entry written; null when the entry was refused. */
	checkInId?: string | null;
	fullName?: string;
	maxAllowedAttendees?: number;
	checkedInCount?: number;
	attendanceStatus?: DoorGuest['attendanceStatus'];
	attendeeCount?: number;
	firstCheckedInAt?: string | null;
	lastCheckedInAt?: string | null;
}

export type DoorCheckInResult =
	| { status: 'not_found' }
	| ({ status: 'ok' | 'full' | 'over_capacity'; checkInId: string | null } & DoorGuest);

type DoorVoidStatus = 'ok' | 'already_voided' | 'not_found';

/** Raw jsonb returned by public.door_void_check_in. */
export interface DoorVoidRpcResult {
	status: DoorVoidStatus;
	checkInId?: string;
	inviteId?: string;
	fullName?: string;
	maxAllowedAttendees?: number;
	checkedInCount?: number;
	attendanceStatus?: DoorGuest['attendanceStatus'];
	attendeeCount?: number;
	firstCheckedInAt?: string | null;
	lastCheckedInAt?: string | null;
}

export type DoorVoidResult =
	{ status: 'not_found' } | ({ status: 'ok' | 'already_voided'; checkInId: string } & DoorGuest);

/** One entry the door recorded for a pass, as the host panel lists it. */
export interface DoorCheckInEntry {
	checkInId: string;
	people: number;
	createdAt: string;
	voidedAt: string | null;
}
