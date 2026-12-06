import type {
	AttendanceStatus,
	DeliveryStatus,
	EntrySource,
	EventRecord,
} from '@/interfaces/rsvp/domain.interface';
import type {
	ShareMessagesConfig,
	ReminderSettings,
} from '@/lib/rsvp/services/shared/share-message-defaults';
import type { ShareMessageDateContext } from '@/lib/rsvp/services/shared/share-message-date';

export interface DashboardGuestItem {
	guestId: string;
	inviteId: string;
	fullName: string;
	phone: string;
	countryCode?: string;
	email?: string | null;
	tags: string[];
	metadata?: Record<string, unknown>;
	maxAllowedAttendees: number;
	maxAllowedChildren?: number;
	attendanceStatus: AttendanceStatus;
	attendeeCount: number;
	childrenCount?: number;
	guestComment: string;
	deliveryStatus: DeliveryStatus;
	firstSharedAt: string | null;
	viewPercentage: number;
	isViewed: boolean;
	firstViewedAt: string | null;
	respondedAt: string | null;
	waShareUrl: string;
	shareText: string;
	updatedAt: string;
	entrySource?: EntrySource;
	eventType?: EventRecord['eventType'];
	eventSlug?: string;
	shortId?: string;
	guestCode?: string;
	hideCelebraMeBranding?: boolean;
	lastReminderSentAt?: string | null;
	lastMemoriesReminderSentAt?: string | null;
	/** Test guest: excluded from totals, funnel, and engagement snapshots. */
	isTest?: boolean;
	/** Guest engagement projections (docs/domains/rsvp/engagement-analytics.md). */
	openCount?: number;
	firstOpenedAt?: string | null;
	lastOpenedAt?: string | null;
	lastPreviewedAt?: string | null;
	maxProgressMilestone?: number;
	/** People the door let in on this pass (voided entries excluded). */
	checkedInCount?: number;
}

/** Host funnel from get_event_engagement_summary; guests only, test guests excluded. */
export interface DashboardEngagementSummary {
	guests: number;
	shared: number;
	previewed: number;
	opened: number;
	formViewed: number;
	formStarted: number;
	responded: number;
	openedNotResponded: number;
	medianSecondsToOpen: number | null;
	trackingStartedAt: string | null;
}

/** The event's photo space while guests can still upload; drives the post-event reminder. */
export interface DashboardMemoriesReminder {
	url: string;
	uploadEndsAt: string;
	timeZone: string;
}

/** Host-set RSVP deadline and whether replies are closed (event time zone). */
export interface DashboardRsvpWindow {
	/** YYYY-MM-DD, inclusive; null = no deadline. */
	deadline: string | null;
	/** "20 de noviembre de 2026"; empty without a deadline. */
	label: string;
	closed: boolean;
	eventDate: string | null;
	eventTimeZone: string;
}

export interface DashboardGuestListResponse {
	eventId: string;
	items: DashboardGuestItem[];
	shareTemplates: ShareMessagesConfig;
	reminderSettings: ReminderSettings;
	shareDateContext: ShareMessageDateContext;
	/** Only for the event owner; members cannot edit the deadline. */
	rsvpWindow?: DashboardRsvpWindow;
	totals: {
		totalInvitations: number;
		totalPeople: number;
		generatedInvitations: number;
		sharedInvitations: number;
		pendingInvitations: number;
		pendingPeople: number;
		confirmedInvitations: number;
		confirmedPeople: number;
		/** Passes reserved for children across the event; adults are derived. */
		totalChildren?: number;
		/** Confirmed attendees who are children. */
		confirmedChildren?: number;
		declinedInvitations: number;
		declinedPeople: number;
		unconfirmedShared: number;
		viewed: number;
	};
	/** Absent or null when the summary could not be loaded; the dashboard hides the funnel. */
	engagement?: DashboardEngagementSummary | null;
	/** Absent or null when the event has no photo space or its upload window is not open. */
	memoriesReminder?: DashboardMemoriesReminder | null;
	updatedAt: string;
}
