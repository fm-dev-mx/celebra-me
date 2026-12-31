import { useCallback, useEffect, useRef, useState } from 'react';
import { useRsvpSubmission } from '@/hooks/use-rsvp-submission';
import { useGatedLocation } from '@/hooks/use-gated-location';
import { getCardAwareScrollTop, getVisibleViewportBounds, doubleRaf } from '@/lib/dom/viewport';
import { isVisualCaptureMode } from '@/lib/invitation/visual-capture-mode';
import '@/styles/invitation/_rsvp.scss';

import type { EventRecord } from '@/interfaces/rsvp/domain.interface';
import type { LocationVisibility, WhatsAppConfig } from '@/lib/adapters/types';
import {
	resolveLabels,
	buildWhatsAppUrl,
	getDefaultRsvpSubcopy,
	ALLOW_RESPONSE_EDITING_BY_DEFAULT,
	type RsvpDefaultCopy,
	type RsvpResponseMessages,
} from '@/components/invitation/rsvp-logic';
import RsvpContext from '@/components/invitation/rsvp-context';
import {
	SubmittedState,
	RsvpClosedState,
	RsvpFormView,
	type RevealedLocation,
} from '@/components/invitation/RSVPComponents';
import { RsvpStepsFormView } from '@/components/invitation/RSVPSteps';
import type { RsvpFlow } from '@/lib/invitation/rsvp-flow';
import type { RsvpVariant } from '@/lib/invitation/section-variants';

/** Tracks the reduced-motion preference after mount, so the first render matches the server. */
function usePrefersReducedMotion(): boolean {
	const [reduced, setReduced] = useState(false);
	useEffect(() => {
		if (typeof window.matchMedia !== 'function') return;
		const query = window.matchMedia('(prefers-reduced-motion: reduce)');
		const sync = () => setReduced(query.matches);
		sync();
		query.addEventListener('change', sync);
		return () => query.removeEventListener('change', sync);
	}, []);
	return reduced;
}

interface RSVPProps {
	eventType: EventRecord['eventType'];
	eventSlug: string;
	subcopy?: string;
	title: string;
	celebrantName?: string;
	guestCap: number;
	/** Demo previews only: children among the guestCap passes. */
	demoMaxChildren?: number;
	accessMode: 'personalized-only' | 'hybrid';
	confirmationMessage: string;
	responseMessages?: RsvpResponseMessages;
	labels?: {
		name?: string;
		guestCount?: string;
		attendance?: string;
		confirmButton?: string;
		phone?: string;
		notesLabel?: string;
		notesPlaceholder?: string;
		guestHint?: string;
		stepAttendance?: string;
		stepDetails?: string;
	};
	locationVisibility?: LocationVisibility;
	variant?: RsvpVariant;
	confirmationMode?: 'api' | 'whatsapp' | 'both';
	flow?: RsvpFlow;
	/** Choosing, focusing and submitting leave the page where it is; for replies that fill one screen. */
	holdPosition?: boolean;
	whatsappConfig?: WhatsAppConfig;
	initialGuestData?: {
		fullName?: string;
		maxAllowedAttendees?: number;
		maxAllowedChildren?: number;
		inviteId?: string;
		attendanceStatus?: 'pending' | 'confirmed' | 'declined';
		attendeeCount?: number;
		childrenCount?: number;
		guestComment?: string;
	};
	isDemoPreview?: boolean;
	revealedLocation?: RevealedLocation;
	allowResponseEditing?: boolean;
	eventStartsAt?: string;
	eventEndsAt?: string;
	eventTimeZone?: string;
	calendarTitle?: string;
	calendarDescription?: string;
	/** Default copy for what the content leaves out; absent means `legacy` (legacy-rsvp-defaults.ts). */
	defaultCopy?: RsvpDefaultCopy;
	/** Host-set deadline, formatted in Spanish; empty or absent hides it. */
	rsvpDeadlineLabel?: string;
	/** True once the deadline day ended in the event time zone. */
	rsvpClosed?: boolean;
}

/* ------------------------------------------------------------------ */
/*  RSVP card-scroll helper                                             */
/*  Positions the card inside the actual visible area after fixed UI.    */
/* ------------------------------------------------------------------ */

function readCssPixelValue(value: string): number {
	const parsed = Number.parseFloat(value);
	return Number.isFinite(parsed) ? parsed : 0;
}

function getFixedRsvpOffsets(): {
	headerHeight: number;
	playerClearance: number;
	safeAreaInsetBottom: number;
} {
	const rootStyles = getComputedStyle(document.documentElement);
	const configuredHeader = readCssPixelValue(
		rootStyles.getPropertyValue('--nav-current-height') ||
			rootStyles.getPropertyValue('--invitation-header-height'),
	);
	const header = document.querySelector<HTMLElement>('#event-header');
	const headerRect = header?.getBoundingClientRect();
	const headerHeight =
		headerRect && headerRect.bottom > 0
			? Math.max(configuredHeader, headerRect.bottom)
			: configuredHeader;
	const player = document.querySelector<HTMLElement>('[data-music-player]');
	const playerRect = player?.getBoundingClientRect();
	const playerClearance = playerRect ? Math.max(0, window.innerHeight - playerRect.top) : 0;

	return {
		headerHeight,
		playerClearance,
		safeAreaInsetBottom: readCssPixelValue(
			rootStyles.getPropertyValue('--rsvp-safe-area-bottom'),
		),
	};
}

function isFullyVisible(element: HTMLElement): boolean {
	const { headerHeight } = getFixedRsvpOffsets();
	const bounds = getVisibleViewportBounds({ headerHeight });
	const rect = element.getBoundingClientRect();
	return rect.top >= bounds.top && rect.bottom <= bounds.bottom;
}

function scrollRsvpCardIntoView(
	target: HTMLElement,
	behavior: ScrollBehavior = 'smooth',
	fillsScreen = false,
): void {
	const section = target.closest('.rsvp-section') as HTMLElement | null;
	const card = section?.querySelector<HTMLElement>('.rsvp');
	const scrollTarget = card ?? section ?? target;
	const offsets = getFixedRsvpOffsets();
	// A reply that fills the screen clears the fixed header with its own padding.
	const top = getCardAwareScrollTop(
		scrollTarget,
		fillsScreen ? { ...offsets, headerHeight: 0 } : offsets,
	);

	window.scrollTo({ top: Math.max(0, top), behavior });
}

/* ------------------------------------------------------------------ */
/*  RSVP component                                                      */
/* ------------------------------------------------------------------ */

const RSVP: React.FC<RSVPProps> = ({
	defaultCopy = 'legacy',
	rsvpDeadlineLabel,
	rsvpClosed = false,
	eventType,
	eventSlug,
	subcopy,
	title,
	celebrantName,
	guestCap,
	demoMaxChildren,
	accessMode,
	confirmationMessage,
	responseMessages,
	labels,
	variant,
	confirmationMode = 'api',
	flow = 'form',
	holdPosition = false,
	whatsappConfig,
	initialGuestData,
	isDemoPreview,
	revealedLocation,
	locationVisibility,
	allowResponseEditing = ALLOW_RESPONSE_EDITING_BY_DEFAULT,
	eventStartsAt,
	eventEndsAt,
	eventTimeZone,
	calendarTitle,
	calendarDescription,
}) => {
	const prefersReducedMotion = usePrefersReducedMotion();
	const successRef = useRef<HTMLDivElement>(null);
	const sectionRef = useRef<HTMLElement>(null);
	const [isEditingResponse, setIsEditingResponse] = useState(false);

	const {
		name,
		phone,
		countryCode,
		showPhoneField,
		isPublicRsvp,
		attendanceStatus,
		attendeeCount,
		childrenCount,
		maxChildren,
		notes,
		nameLocked,
		effectiveGuestCap,
		supportsPlusOnes,
		isSubmitting,
		submitted,
		submitStatus,
		errors,
		touched,
		nameRef,
		phoneRef,
		attendanceRef,
		guestCountRef,
		setName,
		setCountryCode,
		handlePhoneChange,
		setAttendanceStatus,
		setAttendeeCount,
		setChildrenCount,
		setNotes,
		handleBlur,
		handleSubmit,
		startEditingResponse,
		restoreInitialResponse,
		responseInviteId,
		validate,
	} = useRsvpSubmission({
		guestCap,
		demoMaxChildren,
		eventType,
		eventSlug,
		accessMode,
		initialGuestData,
		prefersReducedMotion: !!prefersReducedMotion,
		isDemoPreview,
		defaultCopy,
	});
	const showIdentityFields = isPublicRsvp
		? attendanceStatus !== null && !nameLocked
		: !nameLocked;
	const labelsResolved = resolveLabels(labels, celebrantName, variant, defaultCopy);
	const resolvedSubcopy = subcopy ?? getDefaultRsvpSubcopy(eventType, defaultCopy);
	const showWhatsAppCta =
		submitted &&
		attendanceStatus === 'confirmed' &&
		(confirmationMode === 'both' || confirmationMode === 'whatsapp') &&
		Boolean(whatsappConfig?.phone);
	const initialInviteId = initialGuestData?.inviteId?.trim();
	const locationInviteId = initialInviteId || responseInviteId;

	/* ----- scheduled RSVP recenter ----- */
	const recenterRef = useRef<number | null>(null);

	const scheduleRsvpRecenter = useCallback(() => {
		window.dispatchEvent(new CustomEvent('celebrame:close-navigation'));
		if (holdPosition) return;

		if (recenterRef.current !== null) {
			cancelAnimationFrame(recenterRef.current);
		}

		recenterRef.current = doubleRaf(() => {
			const section = sectionRef.current;
			if (section) {
				scrollRsvpCardIntoView(section, prefersReducedMotion ? 'auto' : 'smooth');
			}
			recenterRef.current = null;
		});
	}, [holdPosition, prefersReducedMotion]);

	/* ----- post-hydration hash correction + post-load recheck + hash change listener ----- */
	useEffect(() => {
		if (typeof window === 'undefined') return;

		const doHashCorrection = (): void => {
			if (window.location.hash !== '#rsvp') return;
			const section = sectionRef.current;
			if (!section) return;

			requestAnimationFrame(() => {
				scrollRsvpCardIntoView(
					section,
					prefersReducedMotion ? 'auto' : 'smooth',
					holdPosition,
				);
			});
		};

		doHashCorrection();

		// One recheck after all assets (images, fonts) have loaded,
		// in case lazy content shifted the layout after the initial scroll.
		const onLoad = (): void => {
			doHashCorrection();
		};

		if (document.readyState === 'complete') {
			onLoad();
		} else {
			window.addEventListener('load', onLoad, { once: true });
		}

		window.addEventListener('hashchange', doHashCorrection);

		return () => {
			window.removeEventListener('hashchange', doHashCorrection);
			window.removeEventListener('load', onLoad);
			if (recenterRef.current !== null) {
				cancelAnimationFrame(recenterRef.current);
			}
		};
	}, [holdPosition, prefersReducedMotion]);

	/* ----- success scroll ----- */
	useEffect(() => {
		if (!submitted || !successRef.current) return;

		setIsEditingResponse(false);
		successRef.current.focus({ preventScroll: true });
		if (holdPosition && isFullyVisible(successRef.current)) return;
		scrollRsvpCardIntoView(
			successRef.current,
			prefersReducedMotion ? 'auto' : 'smooth',
			holdPosition,
		);
	}, [submitted, holdPosition, prefersReducedMotion]);

	const { location: resolvedLocation, error: locationError } = useGatedLocation({
		inviteId: locationInviteId,
		isConfirmed: attendanceStatus === 'confirmed',
		isDemoPreview,
		serverProvidedLocation: revealedLocation,
		locationVisibility,
		submitted,
	});

	/* ----- track attendance transitions ----- */
	const handleAttendanceChange = useCallback(
		(status: 'confirmed' | 'declined') => {
			setAttendanceStatus(status);
			if (status === 'confirmed') {
				setAttendeeCount((current) => {
					const currentCount = typeof current === 'number' ? current : 1;
					return currentCount >= 1 ? currentCount : 1;
				});
			}
			if (touched.attendance) validate();
			scheduleRsvpRecenter();
		},
		[setAttendeeCount, touched.attendance, validate, scheduleRsvpRecenter],
	);

	const handleChangeResponse = useCallback(() => {
		setIsEditingResponse(true);
		startEditingResponse();
	}, [startEditingResponse]);

	const handleCancelEdit = useCallback(() => {
		setIsEditingResponse(false);
		restoreInitialResponse();
	}, [restoreInitialResponse]);

	// Steps keep the same fields and submission; only the presentation changes.
	const FormView = flow === 'steps' ? RsvpStepsFormView : RsvpFormView;

	// Reference captures need entrance motion settled. Marking the section after hydration keeps
	// the server-rendered markup identical.
	const rootRef = useRef<HTMLElement>(null);
	useEffect(() => {
		if (isVisualCaptureMode()) rootRef.current?.setAttribute('data-motion', 'off');
	}, []);

	// Field entrance waits for the form to reach the viewport, then plays once (CSS keeps the
	// animation paused until `data-in-view` is set; reduced motion and `data-motion='off'` skip it).
	useEffect(() => {
		const root = rootRef.current;
		if (!root) return;
		const reveal = () => root.setAttribute('data-in-view', '');
		if (typeof IntersectionObserver === 'undefined') {
			reveal();
			return;
		}
		const observer = new IntersectionObserver(
			(entries) => {
				if (!entries.some((entry) => entry.isIntersecting)) return;
				reveal();
				observer.disconnect();
			},
			{ threshold: 0.15 },
		);
		observer.observe(root);
		return () => observer.disconnect();
	}, []);

	// The first render never animates; only later closed/success/form changes do.
	const stateKey = rsvpClosed && !submitted ? 'closed' : submitted ? 'success' : 'form';
	const initialStateKey = useRef(stateKey);
	const stateChanged = useRef(false);
	if (stateKey !== initialStateKey.current) stateChanged.current = true;
	const stateEnterClass = stateChanged.current ? ' rsvp-state--enter' : '';

	return (
		<section
			ref={rootRef}
			data-screenshot-section="rsvp"
			className="rsvp-section"
			data-rsvp-flow={flow}
		>
			<RsvpContext.Provider
				value={{
					eventType,
					defaultCopy,
					deadlineLabel: rsvpDeadlineLabel || undefined,
					maxChildren,
					childrenCount,
					onChildrenCountChange: (value) => {
						// Adults keep their count; the total follows the children.
						const adults = Math.max(
							0,
							(Number(attendeeCount) || 0) -
								Math.min(Number(childrenCount) || 0, maxChildren),
						);
						const nextChildren = Math.max(0, Number.parseInt(value, 10) || 0);
						setChildrenCount(value);
						setAttendeeCount(adults + Math.min(nextChildren, maxChildren));
						if (touched.childrenCount) validate();
					},
				}}
			>
				{/* Only state changes animate (keyed remount), so the first render stays visible. */}
				{rsvpClosed && !submitted ? (
					<div key="rsvp-closed">
						<RsvpClosedState title={title} variant={variant} />
					</div>
				) : submitted ? (
					<div
						key="rsvp-success"
						className={`rsvp-state rsvp-state--success${stateEnterClass}`}
					>
						<SubmittedState
							ref={successRef}
							title={title}
							variant={variant}
							onFocusCapture={scheduleRsvpRecenter}
							name={name}
							attendanceStatus={attendanceStatus}
							confirmationMessage={confirmationMessage}
							celebrantName={celebrantName}
							responseMessages={responseMessages}
							revealedLocation={resolvedLocation}
							locationError={locationError}
							allowResponseEditing={allowResponseEditing && !rsvpClosed}
							onChangeResponse={handleChangeResponse}
							showWhatsAppCta={showWhatsAppCta}
							whatsAppUrl={buildWhatsAppUrl({
								whatsappConfig,
								attendanceStatus,
								attendeeCount,
								childrenCount: Number(childrenCount) || 0,
								name,
								title,
							})}
							eventStartsAt={eventStartsAt}
							eventEndsAt={eventEndsAt}
							eventTimeZone={eventTimeZone}
							eventSlug={eventSlug}
							calendarTitle={calendarTitle}
							calendarDescription={calendarDescription}
						/>
					</div>
				) : (
					<div
						key="rsvp-form"
						className={`rsvp-state rsvp-state--form${stateEnterClass}`}
					>
						<FormView
							ref={sectionRef}
							onValidate={validate}
							title={title}
							subcopy={resolvedSubcopy}
							variant={variant}
							onFocusCapture={scheduleRsvpRecenter}
							prefersReducedMotion={!!prefersReducedMotion}
							nameLocked={nameLocked}
							nameLabel={labelsResolved.nameLabel}
							guestCountLabel={labelsResolved.guestCountLabel}
							attendanceLabel={labelsResolved.attendanceLabel}
							buttonLabel={labelsResolved.buttonLabel}
							phoneLabel={labelsResolved.phoneLabel}
							notesLabel={labelsResolved.notesLabel}
							notesPlaceholder={labelsResolved.notesPlaceholder}
							guestHint={labels?.guestHint}
							stepAttendance={labels?.stepAttendance}
							stepDetails={labels?.stepDetails}
							name={name}
							phone={phone}
							countryCode={countryCode}
							showPhoneField={showPhoneField}
							showIdentityFields={showIdentityFields}
							touched={touched}
							errors={errors}
							attendanceStatus={attendanceStatus}
							supportsPlusOnes={supportsPlusOnes}
							effectiveGuestCap={effectiveGuestCap}
							attendeeCount={attendeeCount}
							notes={notes}
							isSubmitting={isSubmitting}
							submitStatus={submitStatus}
							nameRef={nameRef}
							phoneRef={phoneRef}
							attendanceRef={attendanceRef}
							guestCountRef={guestCountRef}
							isDemoPreview={isDemoPreview}
							showCancelEdit={isEditingResponse}
							onSubmit={handleSubmit}
							onCancelEdit={handleCancelEdit}
							onNameChange={(value) => {
								setName(value);
								if (touched.name) validate();
							}}
							onPhoneChange={(value) => {
								handlePhoneChange(value);
								if (touched.phone) validate();
							}}
							onCountryCodeChange={(value) => {
								setCountryCode(value);
								if (touched.phone) validate();
							}}
							onAttendanceChange={handleAttendanceChange}
							onGuestCountChange={(value) => {
								setAttendeeCount(value);
								if (touched.guestCount) validate();
							}}
							onNotesChange={setNotes}
							onBlur={handleBlur}
						/>
					</div>
				)}
			</RsvpContext.Provider>
		</section>
	);
};

export default RSVP;
