import type {
	AttendanceStatus,
	DeliveryFilter,
	EntrySource,
	EventRecord,
	GuestInvitationRecord,
	ResponseSource,
} from '@/interfaces/rsvp/domain.interface';
import type {
	AppUserRole,
	AppUserRoleRecord,
	EventMembershipRecord,
} from '@/interfaces/auth/session.interface';

export interface GuestFilters {
	eventId: string;
	status?: AttendanceStatus | 'all' | 'viewed';
	search?: string;
	delivery?: DeliveryFilter;
}

export interface CreateGuestInput {
	eventId: string;
	fullName: string;
	phone?: string | null;
	countryCode?: string;
	maxAllowedAttendees: number;
	maxAllowedChildren?: number;
	tags?: string[];
	shortId?: string;
	entrySource?: EntrySource;
	isTest?: boolean;
}

export interface UpdateGuestInput {
	guestId: string;
	fullName?: string;
	phone?: string | null;
	countryCode?: string;
	maxAllowedAttendees?: number;
	maxAllowedChildren?: number;
	attendanceStatus?: AttendanceStatus;
	attendeeCount?: number;
	childrenCount?: number;
	guestComment?: string;
	deliveryStatus?: 'generated' | 'shared';
	firstSharedAt?: string | null;
	viewPercentage?: number;
	isViewed?: boolean;
	lastResponseSource?: ResponseSource;
	respondedAt?: string | null;
	tags?: string[];
	hideCelebraMeBranding?: boolean;
	lastReminderSentAt?: string | null;
	lastMemoriesReminderSentAt?: string | null;
	isTest?: boolean;
}

export type EventRow = {
	id: string;
	owner_user_id: string;
	slug: string;
	event_type: EventRecord['eventType'];
	title: string;
	status: EventRecord['status'];
	published_at: string | null;
	invitation_project_id: string | null;
	branding_removal_guest_limit?: number | null;
	guest_code_links?: boolean | null;
	rsvp_deadline?: string | null;
	created_at: string;
	updated_at: string;
};

export type GuestRow = {
	id: string;
	invite_id: string;
	event_id: string;
	full_name: string;
	phone: string;
	country_code: string | null;
	max_allowed_attendees: number;
	max_allowed_children?: number | null;
	attendance_status: AttendanceStatus;
	attendee_count: number;
	children_count?: number | null;
	guest_comment: string;
	delivery_status: 'generated' | 'shared';
	first_shared_at: string | null;
	first_viewed_at: string | null;
	last_viewed_at: string | null;
	view_percentage: number;
	is_viewed: boolean;
	responded_at: string | null;
	last_response_source: ResponseSource;
	entry_source?: EntrySource;
	created_at: string;
	updated_at: string;
	tags: string[];
	short_id?: string;
	guest_code?: string;
	hide_celebra_me_branding: boolean;
	last_reminder_sent_at: string | null;
	last_memories_reminder_sent_at?: string | null;
	is_test: boolean;
	open_count: number;
	first_opened_at: string | null;
	last_opened_at: string | null;
	last_previewed_at: string | null;
	max_progress_milestone: number;
	checked_in_count?: number;
};

export type UserRoleRow = {
	user_id: string;
	role: AppUserRole;
	created_at: string;
	updated_at: string;
};

export type EventMembershipRow = {
	id: string;
	event_id: string;
	user_id: string;
	membership_role: 'owner' | 'manager';
	created_at: string;
	updated_at: string;
};

const EVENT_COLUMN_LIST = [
	'id',
	'owner_user_id',
	'slug',
	'event_type',
	'title',
	'status',
	'published_at',
	'invitation_project_id',
	'branding_removal_guest_limit',
	'guest_code_links',
	'rsvp_deadline',
	'created_at',
	'updated_at',
] as const;

export const EVENT_COLUMNS = EVENT_COLUMN_LIST.join(',');
export const GUEST_COLUMNS =
	'id,invite_id,event_id,full_name,phone,country_code,max_allowed_attendees,max_allowed_children,attendance_status,attendee_count,children_count,guest_comment,delivery_status,first_shared_at,first_viewed_at,last_viewed_at,view_percentage,is_viewed,responded_at,last_response_source,entry_source,created_at,updated_at,tags,short_id,guest_code,hide_celebra_me_branding,last_reminder_sent_at,last_memories_reminder_sent_at,is_test,open_count,first_opened_at,last_opened_at,last_previewed_at,max_progress_milestone,checked_in_count';

export function toEventRecord(row: EventRow): EventRecord {
	return {
		id: row.id,
		ownerUserId: row.owner_user_id,
		slug: row.slug,
		eventType: row.event_type,
		title: row.title,
		status: row.status,
		publishedAt: row.published_at,
		invitationId: row.invitation_project_id,
		brandingRemovalGuestLimit: row.branding_removal_guest_limit ?? 0,
		guestCodeLinks: row.guest_code_links ?? false,
		rsvpDeadline: row.rsvp_deadline ?? null,
		createdAt: row.created_at,
		updatedAt: row.updated_at,
	};
}

export function toGuestRecord(row: GuestRow): GuestInvitationRecord {
	return {
		id: row.id,
		inviteId: row.invite_id,
		eventId: row.event_id,
		fullName: row.full_name,
		phone: row.phone,
		countryCode: row.country_code ?? undefined,
		maxAllowedAttendees: row.max_allowed_attendees,
		maxAllowedChildren: row.max_allowed_children ?? 0,
		attendanceStatus: row.attendance_status,
		attendeeCount: row.attendee_count,
		childrenCount: row.children_count ?? 0,
		guestComment: row.guest_comment,
		deliveryStatus: row.delivery_status,
		firstSharedAt: row.first_shared_at,
		firstViewedAt: row.first_viewed_at,
		lastViewedAt: row.last_viewed_at,
		viewPercentage: row.view_percentage ?? 0,
		isViewed: row.is_viewed ?? false,
		respondedAt: row.responded_at,
		lastResponseSource: row.last_response_source,
		entrySource: row.entry_source ?? 'dashboard',
		createdAt: row.created_at,
		updatedAt: row.updated_at,
		tags: row.tags || [],
		shortId: row.short_id,
		guestCode: row.guest_code,
		hideCelebraMeBranding: row.hide_celebra_me_branding,
		lastReminderSentAt: row.last_reminder_sent_at,
		lastMemoriesReminderSentAt: row.last_memories_reminder_sent_at ?? null,
		isTest: row.is_test ?? false,
		openCount: row.open_count ?? 0,
		firstOpenedAt: row.first_opened_at ?? null,
		lastOpenedAt: row.last_opened_at ?? null,
		lastPreviewedAt: row.last_previewed_at ?? null,
		maxProgressMilestone: row.max_progress_milestone ?? 0,
		checkedInCount: row.checked_in_count ?? 0,
	};
}

export function toRoleRecord(row: UserRoleRow): AppUserRoleRecord {
	return {
		userId: row.user_id,
		role: row.role,
		createdAt: row.created_at,
		updatedAt: row.updated_at,
	};
}

export function toMembershipRecord(row: EventMembershipRow): EventMembershipRecord {
	return {
		id: row.id,
		eventId: row.event_id,
		userId: row.user_id,
		membershipRole: row.membership_role,
		createdAt: row.created_at,
		updatedAt: row.updated_at,
	};
}
