import type { EventType } from '@/lib/theme/theme-contract';

export type AttendanceStatus = 'pending' | 'confirmed' | 'declined';
export type DeliveryStatus = 'generated' | 'shared';
export type DeliveryFilter = DeliveryStatus | 'all';
export type ResponseSource = 'link' | 'admin' | 'generic_link';
export type EntrySource = 'dashboard' | 'generic_public';

export interface EventRecord {
	id: string;
	ownerUserId: string;
	slug: string;
	eventType: EventType;
	title: string;
	status: 'draft' | 'published' | 'archived';
	publishedAt: string | null;
	invitationId: string | null;
	/** Guests that may hide Celebra-me branding; 0 means the add-on is off for the event. */
	brandingRemovalGuestLimit: number;
	/** Guest links use /{slug}/{guestCode}; false keeps /i/{shortId} (events before 2026-10-20). */
	guestCodeLinks?: boolean;
	/** Host-set last RSVP day (YYYY-MM-DD, event time zone, inclusive); null = none. */
	rsvpDeadline?: string | null;
	createdAt: string;
	updatedAt: string;
}

export interface GuestInvitationRecord {
	id: string;
	inviteId: string;
	eventId: string;
	fullName: string;
	phone: string;
	countryCode?: string;
	maxAllowedAttendees: number;
	/** Passes reserved for children; adults = passes - children. */
	maxAllowedChildren?: number;
	attendanceStatus: AttendanceStatus;
	attendeeCount: number;
	/** Confirmed attendees who are children. */
	childrenCount?: number;
	guestComment: string;
	deliveryStatus: DeliveryStatus;
	firstSharedAt: string | null;
	firstViewedAt: string | null;
	lastViewedAt: string | null;
	viewPercentage: number;
	isViewed: boolean;
	respondedAt: string | null;
	lastResponseSource: ResponseSource;
	entrySource?: EntrySource;
	createdAt: string;
	updatedAt: string;
	tags?: string[];
	shortId?: string;
	guestCode?: string;
	hideCelebraMeBranding?: boolean;
	lastReminderSentAt?: string | null;
	lastMemoriesReminderSentAt?: string | null;
	isTest?: boolean;
	openCount?: number;
	firstOpenedAt?: string | null;
	lastOpenedAt?: string | null;
	lastPreviewedAt?: string | null;
	maxProgressMilestone?: number;
	/** People the door let in on this pass (voided entries excluded). */
	checkedInCount?: number;
}

export interface GuestInvitationDTO {
	guestId: string;
	inviteId: string;
	fullName: string;
	phone: string;
	countryCode?: string;
	maxAllowedAttendees: number;
	/** Passes reserved for children; adults = passes - children. */
	maxAllowedChildren?: number;
	attendanceStatus: AttendanceStatus;
	attendeeCount: number;
	/** Confirmed attendees who are children. */
	childrenCount?: number;
	guestComment: string;
	deliveryStatus: DeliveryStatus;
	firstSharedAt: string | null;
	firstViewedAt: string | null;
	viewPercentage: number;
	isViewed: boolean;
	respondedAt: string | null;
	waShareUrl: string;
	shareText: string;
	updatedAt: string;
	entrySource?: EntrySource;
	tags: string[];
	eventType?: EventRecord['eventType'];
	eventSlug?: string;
	shortId?: string;
	guestCode?: string;
	hideCelebraMeBranding?: boolean;
	lastReminderSentAt?: string | null;
	lastMemoriesReminderSentAt?: string | null;
	isTest?: boolean;
	openCount?: number;
	firstOpenedAt?: string | null;
	lastOpenedAt?: string | null;
	lastPreviewedAt?: string | null;
	maxProgressMilestone?: number;
	/** People the door let in on this pass (voided entries excluded). */
	checkedInCount?: number;
}

export interface DashboardGuestMutationResponse {
	item: GuestInvitationDTO;
	updatedAt: string;
	source: 'mutation';
}

export interface GuestRSVPSubmitDTO {
	attendanceStatus: 'confirmed' | 'declined';
	attendeeCount: number;
	childrenCount?: number;
	guestComment?: string;
}
