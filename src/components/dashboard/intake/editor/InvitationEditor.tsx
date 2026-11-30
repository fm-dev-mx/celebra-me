/* eslint-disable max-lines -- Editor shell with 12+ sections; extracted panels to separate files */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { EDITOR_SPLIT_BREAKPOINT } from '@/lib/editor/constants';
import { buildPreviewUrl } from '@/lib/editor/preview-url';
import GalleryEditor from '@/components/dashboard/intake/editor/GalleryEditor';
import ItineraryEditor from '@/components/dashboard/intake/editor/ItineraryEditor';
import LocationSectionEditor from '@/components/dashboard/intake/editor/LocationSectionEditor';
import FamilySectionEditor from '@/components/dashboard/intake/editor/FamilySectionEditor';
import MainSectionEditor from '@/components/dashboard/intake/editor/MainSectionEditor';
import MetadataSection from '@/components/dashboard/intake/editor/MetadataSection';
import PublicationSection from '@/components/dashboard/intake/editor/PublicationSection';
import SectionCard from '@/components/dashboard/intake/editor/SectionCard';
import CountdownSectionEditor from '@/components/dashboard/intake/editor/CountdownSectionEditor';
import EditorConfirmationModals, {
	type EditorConfirmationState,
} from '@/components/dashboard/intake/editor/EditorConfirmationModals';
import EditorHeaderBanner from '@/components/dashboard/intake/editor/EditorHeaderBanner';
import MessagesSectionEditor from '@/components/dashboard/intake/editor/MessagesSectionEditor';
import MusicSectionEditor from '@/components/dashboard/intake/editor/MusicSectionEditor';
import RsvpSectionEditor from '@/components/dashboard/intake/editor/RsvpSectionEditor';
import EnvelopeSectionEditor from '@/components/dashboard/intake/editor/EnvelopeSectionEditor';
import GiftsSectionEditor from '@/components/dashboard/intake/editor/GiftsSectionEditor';
import SharingSectionEditor from '@/components/dashboard/intake/editor/SharingSectionEditor';
import EditorActionBar from '@/components/dashboard/intake/editor/EditorActionBar';
import OrderDraftSource from '@/components/dashboard/intake/editor/OrderDraftSource';
import EditorPreviewPane from '@/components/dashboard/intake/editor/EditorPreviewPane';
import EditorSidebar from '@/components/dashboard/intake/editor/EditorSidebar';
import AssetPicker from '@/components/dashboard/intake/editor/AssetPicker';
import AssetLibraryPanel from '@/components/dashboard/intake/editor/AssetLibraryPanel';
import type {
	InvitationEditorContextDTO,
	InvitationEditorMetadata,
	InvitationPublicationPreflightDTO,
} from '@/lib/dashboard/dto/intake';
import { useInvitationEditor } from '@/hooks/use-invitation-editor';
import { useAssetLibrary } from '@/lib/intake/use-asset-library';
import type { InvitationEditorSectionKey } from '@/lib/intake/schemas/invitation-editor.schema';
import type { DraftContent } from '@/lib/intake/schemas/invitation-content-draft.schema';
import { ApiError, toErrorMessage } from '@/lib/rsvp/core/errors';
import { getPublicSlug } from '@/lib/intake/slug';
import {
	DEFAULT_INVITATION_MESSAGE,
	DEFAULT_REMINDER_MESSAGE,
	DEFAULT_PREVIEW_CONTEXT,
} from '@/lib/rsvp/services/shared/share-message-defaults';
import { buildShareMessageDateContext } from '@/lib/rsvp/services/shared/share-message-date';
import { useConfirmAction } from '@/hooks/use-confirm-action';
import { CONTENT_SECTION_KEYS, type ContentSectionKey } from '@/lib/theme/theme-contract';
import {
	getEditorSectionById,
	isManagedOnlySectionKey,
	EDITOR_SECTION_PRESENTATION,
	type EditorSectionId,
} from '@/lib/intake/invitation-section-registry';
import { supportsEnvelopeSealColorOptions } from '@/lib/intake/labels';
import {
	applySectionToBaseline,
	buildSectionSaveValue,
	getDirtySectionKey,
	isSectionUnchanged,
} from '@/lib/intake/services/section-content-mapper';
import {
	getPublicationFeedback,
	type PublicationFeedback,
} from '@/lib/intake/publication-feedback';

interface Props {
	initialContext: InvitationEditorContextDTO;
}

type PickerField =
	| 'hero.backgroundImage'
	| 'hero.backgroundImageDesktop'
	| 'hero.backgroundImageMobile'
	| 'hero.portrait'
	| 'family.featuredImage'
	| 'thankYou.image'
	| 'sharing.ogImage'
	| `location.${string}.image`;

const SOURCE_LABELS: Record<string, string> = {
	draft: 'Borrador',
	published: 'Versión pública',
	empty: 'Vacío',
};

const EDITOR_SECTION_KEYS: Record<string, string[]> = {
	hero: ['title', 'description', 'hero'],
	main: ['title', 'description', 'hero'],
	quote: ['quote'],
	family: ['family'],
	location: ['location', 'eventTiming'],
	countdown: ['countdown'],
	itinerary: ['itinerary'],
	rsvp: ['rsvp'],
	music: ['music'],
	envelope: ['envelope'],
	gifts: ['gifts'],
	thankYou: ['thankYou'],
	messages: ['quote', 'thankYou'],
	gallery: ['gallery'],
	photoNotes: ['photoNotes'],
	publication: ['sectionOrder'],
	sharing: ['sharing'],
};

function uniqueSectionPresentation(sections: string[]) {
	const presented = new Map<string, { id: string; label: string }>();
	for (const section of sections) {
		const p = EDITOR_SECTION_PRESENTATION[section];
		if (p) presented.set(p.id, p);
	}
	return Array.from(presented.values());
}

/** Sections an operator may toggle here; managed-only sections stay out of the list. */
const EDITABLE_SECTION_KEYS: readonly ContentSectionKey[] = CONTENT_SECTION_KEYS.filter(
	(section) => !isManagedOnlySectionKey(section),
);

export function getCriticalSections(eventType: string, rsvpEnabled: boolean): Set<string> {
	const critical = new Set<string>(['hero', 'location']);
	if (eventType !== 'cumple') critical.add('family');
	if (rsvpEnabled) critical.add('rsvp');
	return critical;
}

function metadataFromContext(context: InvitationEditorContextDTO): InvitationEditorMetadata {
	const {
		title,
		slug,
		status,
		clientName,
		clientEmail,
		clientWhatsapp,
		photosReceived,
		createdBy,
	} = context.invitation;
	return {
		title,
		slug,
		status,
		clientName,
		clientEmail,
		clientWhatsapp,
		photosReceived,
		createdBy,
	};
}

// eslint-disable-next-line complexity -- Editor shell with 12+ sections tracking dirty/error/saving state independently
export default function InvitationEditor({ initialContext }: Props) {
	const editor = useInvitationEditor(initialContext);
	const invitationId = editor.context.invitation.id;
	const assetLookupSlug = editor.context.assetLookupSlug;
	const { assets: editorAssets } = useAssetLibrary(invitationId);
	const [content, setContent] = useState(editor.context.content);
	const [metadata, setMetadata] = useState(() => metadataFromContext(initialContext));
	const [contentBaseline, setContentBaseline] = useState(editor.context.content);
	const [metadataBaseline, setMetadataBaseline] = useState(() =>
		metadataFromContext(initialContext),
	);
	const [dirty, setDirty] = useState<Set<string>>(new Set());
	// Latest values, so a save can tell whether the admin kept typing while it was in flight.
	const latestContent = useRef(content);
	const latestMetadata = useRef(metadata);
	useEffect(() => {
		latestContent.current = content;
		latestMetadata.current = metadata;
	}, [content, metadata]);
	const [errors, setErrors] = useState<Record<string, string>>({});
	const [success, setSuccess] = useState<Record<string, string>>({});
	const [previewVersion, setPreviewVersion] = useState(0);
	const [previewHash, setPreviewHash] = useState('');
	const [metadataConflict, setMetadataConflict] = useState(false);
	const [selectedSection, setSelectedSection] = useState<EditorSectionId>('hero');
	const previewPaneRef = useRef<HTMLElement | null>(null);
	const refreshSavedPreview = useCallback(() => {
		setPreviewVersion((version) => version + 1);
	}, []);

	const handleSelectSection = useCallback((sectionId: string) => {
		const section = getEditorSectionById(sectionId);
		if (!section) return;
		setSelectedSection(section.id);
		setPreviewHash(section.previewAnchor);
	}, []);

	useEffect(() => {
		const warn = (event: BeforeUnloadEvent) => {
			if (dirty.size === 0) return;
			event.preventDefault();
		};
		window.addEventListener('beforeunload', warn);
		return () => window.removeEventListener('beforeunload', warn);
	}, [dirty]);

	const markDirty = (section: string) => {
		setDirty((current) => new Set(current).add(section));
		setSuccess((current) => ({ ...current, [section]: '' }));
	};

	const settleSaved = (section: string, unchanged: boolean, message: string) => {
		setDirty((current) => {
			const next = new Set(current);
			if (unchanged) next.delete(section);
			else next.add(section);
			return next;
		});
		if (unchanged) setSuccess((current) => ({ ...current, [section]: message }));
	};

	const updateContent = <Key extends keyof DraftContent>(key: Key, value: DraftContent[Key]) => {
		setContent((current) => ({ ...current, [key]: value }));
		markDirty(getDirtySectionKey(key));
	};

	const updateContentBaseline = (section: InvitationEditorSectionKey, value: DraftContent) => {
		setContentBaseline((current) => applySectionToBaseline(current, section, value));
	};

	const saveSection = async (
		section: InvitationEditorSectionKey,
		expectedUpdatedAt?: string,
		shouldRefreshPreview = true,
	) => {
		setErrors((current) => ({ ...current, [section]: '' }));
		try {
			const result = await editor.saveSection(
				section,
				buildSectionSaveValue(contentBaseline, content, section),
				expectedUpdatedAt,
			);
			updateContentBaseline(section, content);
			settleSaved(
				section,
				isSectionUnchanged(content, latestContent.current, section),
				'Sección guardada.',
			);
			if (shouldRefreshPreview) refreshSavedPreview();
			return result;
		} catch (error) {
			setErrors((current) => ({
				...current,
				[section]: toErrorMessage(error, 'No se pudo guardar la sección.'),
			}));
		}
	};

	const saveMetadata = async (expectedUpdatedAt?: string, shouldRefreshPreview = true) => {
		setMetadataConflict(false);
		setErrors((current) => ({ ...current, metadata: '' }));
		try {
			const invitation = await editor.saveMetadata(metadata, expectedUpdatedAt);
			const nextMetadata = metadataFromContext({ ...editor.context, invitation });
			const unchanged = latestMetadata.current === metadata;
			if (unchanged) setMetadata(nextMetadata);
			setMetadataBaseline(nextMetadata);
			settleSaved('metadata', unchanged, 'Datos guardados.');
			if (shouldRefreshPreview) refreshSavedPreview();
			return invitation;
		} catch (error) {
			const isConflict = error instanceof ApiError && error.code === 'conflict';
			if (isConflict) {
				setMetadataConflict(true);
				setErrors((current) => ({
					...current,
					metadata:
						'Los datos cambiaron desde que abrió esta vista. Recargue para continuar.',
				}));
			} else {
				setErrors((current) => ({
					...current,
					metadata: toErrorMessage(error, 'No se pudieron guardar los datos.'),
				}));
			}
		}
	};

	const [publishedSlug, setPublishedSlug] = useState<string | null>(null);
	const [confirmation, setConfirmation] = useState<EditorConfirmationState>(null);
	const [publicationPreflight, setPublicationPreflight] =
		useState<InvitationPublicationPreflightDTO | null>(null);
	const publicationIdempotencyKey = useRef<string | null>(null);
	const [publicationFeedback, setPublicationFeedback] = useState<PublicationFeedback>({
		state: 'idle',
	});
	const [publicationFailurePhase, setPublicationFailurePhase] = useState<
		'preflight' | 'publish' | null
	>(null);
	const [pickerField, setPickerField] = useState<PickerField | null>(null);

	const requestAssignOwner = useCallback(() => setConfirmation('assign-owner'), []);

	const assignOwner = useCallback(async () => {
		try {
			const result = await editor.assignOwner();
			const nextMetadata = metadataFromContext({
				...editor.context,
				invitation: result.invitation,
			});
			setMetadata(nextMetadata);
			setMetadataBaseline(nextMetadata);
			setSuccess((current) => ({
				...current,
				metadata: 'Propietario asignado correctamente.',
			}));
		} catch (error) {
			setErrors((current) => ({
				...current,
				metadata: toErrorMessage(error, 'No se pudo asignar el propietario.'),
			}));
		} finally {
			setConfirmation(null);
		}
	}, [editor.assignOwner, editor.context]);

	const sharingResetConfirm = useConfirmAction(() => {
		updateContent('sharing', {
			invitation: DEFAULT_INVITATION_MESSAGE,
			reminder: DEFAULT_REMINDER_MESSAGE,
		});
	});

	const loadPublicationPreflight = async () => {
		setPublicationFeedback({ state: 'idle' });
		setPublicationFailurePhase(null);
		try {
			const preflight = await editor.preflightPublication();
			setPublicationPreflight(preflight);
			publicationIdempotencyKey.current = crypto.randomUUID();
		} catch (error) {
			setPublicationFeedback(getPublicationFeedback(error));
			setPublicationFailurePhase('preflight');
		}
	};

	const requestPublicationConfirmation = async () => {
		setConfirmation('publish');
		setPublicationPreflight(null);
		publicationIdempotencyKey.current = null;
		await loadPublicationPreflight();
	};

	const publish = async () => {
		if (!publicationPreflight || !publicationIdempotencyKey.current) return;
		setPublicationFeedback({ state: 'idle' });
		setPublicationFailurePhase(null);
		try {
			const ctx = await editor.publish({
				...publicationPreflight,
				idempotencyKey: publicationIdempotencyKey.current,
			});
			setSuccess((current) => ({
				...current,
				publish: 'Cambios publicados correctamente.',
			}));
			const slug = getPublicSlug(ctx.invitation);
			setPublishedSlug(slug);
			// The response context is the committed publication baseline. The preflight
			// describes the version that was just published, so it must not remain visible.
			setPublicationPreflight(null);
			publicationIdempotencyKey.current = null;
			refreshSavedPreview();
			setPublicationFeedback({
				state: 'success',
				message:
					'Los cambios se publicaron correctamente. Ya puede abrir la invitación pública.',
			});
		} catch (error) {
			setPublicationFeedback(getPublicationFeedback(error));
			setPublicationFailurePhase('publish');
		}
	};

	const closePublicationConfirmation = () => {
		if (editor.operation.type === 'publishing' || editor.operation.type === 'preflighting')
			return;
		setConfirmation(null);
		setPublicationPreflight(null);
		setPublicationFeedback({ state: 'idle' });
		setPublicationFailurePhase(null);
		publicationIdempotencyKey.current = null;
	};

	const confirmPublicationAction = () => {
		if (publicationFeedback.state === 'success') {
			closePublicationConfirmation();
			return;
		}
		if (publicationFeedback.state === 'error') {
			if (!publicationFeedback.retryable) {
				closePublicationConfirmation();
				return;
			}
			if (publicationFailurePhase === 'preflight') {
				void loadPublicationPreflight();
				return;
			}
		}
		void publish();
	};

	const main = content.hero ?? {};
	const family = content.family ?? {};
	const location = content.location ?? {};
	const locationWithTiming = { ...location, eventTiming: content.eventTiming };
	const countdown = content.countdown ?? {};
	const rsvp = content.rsvp ?? {};
	const music = content.music ?? {};
	const envelope = content.envelope ?? {};
	const gifts = content.gifts ?? { items: [] };
	const giftItems = gifts.items ?? [];
	const messages = { quote: content.quote ?? {}, thankYou: content.thankYou ?? {} };
	const photoNotes = content.photoNotes ?? {};
	const sharing = content.sharing ?? {};
	const sectionOrder = content.sectionOrder ?? [...EDITABLE_SECTION_KEYS];

	const updateGiftItem = (index: number, patch: Record<string, unknown>) => {
		updateContent('gifts', {
			...gifts,
			items: giftItems.map((item, i) => (i === index ? { ...item, ...patch } : item)),
		});
	};

	const updateHero = (patch: Partial<typeof main>) =>
		updateContent('hero', { ...main, ...patch });
	const updateFamily = (patch: Partial<typeof family>) =>
		updateContent('family', { ...family, ...patch });
	const updateLocation = (patch: Partial<typeof locationWithTiming>) => {
		const { eventTiming, ...locationPatch } = patch;
		if (eventTiming !== undefined) updateContent('eventTiming', eventTiming);
		if (Object.keys(locationPatch).length > 0) {
			updateContent('location', { ...location, ...locationPatch });
		}
	};
	const updateCountdown = (patch: Partial<typeof countdown>) =>
		updateContent('countdown', { ...countdown, ...patch });
	const updateRsvp = (patch: Partial<typeof rsvp>) =>
		updateContent('rsvp', { ...rsvp, ...patch });

	const updateRsvpResponseMessage = (
		status: 'confirmed' | 'declined',
		field: 'title' | 'subtitle',
		value: string,
	) => {
		updateRsvp({
			responseMessages: {
				...rsvp.responseMessages,
				[status]: {
					...rsvp.responseMessages?.[status],
					[field]: value || undefined,
				},
			},
		});
	};

	const sectionSource = useCallback(
		(section: string): { source: string; label: string } | undefined => {
			const definition = getEditorSectionById(section);
			const key = definition?.saveSectionKey ?? section;
			const keys = EDITOR_SECTION_KEYS[section] ?? EDITOR_SECTION_KEYS[key];
			if (!keys) return undefined;
			for (const source of ['draft', 'published'] as const) {
				if (keys.some((key) => editor.context.sectionStates[key] === source)) {
					return { source, label: SOURCE_LABELS[source] };
				}
			}
			return { source: 'empty', label: SOURCE_LABELS.empty };
		},
		[editor.context.sectionStates],
	);

	const getSectionHasContent = useCallback(
		(sectionId: string): boolean => {
			const def = getEditorSectionById(sectionId);
			if (!def) return false;
			if (def.draftContentKeys.length === 0) return true;
			return def.draftContentKeys.some(
				(key) =>
					editor.context.sectionStates[key] &&
					editor.context.sectionStates[key] !== 'empty',
			);
		},
		[editor.context.sectionStates],
	);

	const hasDraft = editor.context.draftStatus !== null;
	const noDraftWarning =
		hasDraft || editor.context.contentSource === 'empty'
			? null
			: 'Esta invitación aún no tiene un borrador. Al guardar cualquier sección se creará un borrador a partir del contenido existente.';

	const rsvpEnabled = useMemo(
		() =>
			editor.context.rsvpLink.status !== 'missing' ||
			editor.context.sectionStates.rsvp !== 'empty',
		[editor.context.rsvpLink.status, editor.context.sectionStates.rsvp],
	);

	const eventType = editor.context.invitation.eventType;
	const themeId = editor.context.invitation.themeId;
	const supportsSealColorOptions = supportsEnvelopeSealColorOptions({ assetLookupSlug });

	const criticalSections = useMemo(
		() => getCriticalSections(eventType, rsvpEnabled),
		[eventType, rsvpEnabled],
	);

	const emptySectionsDetail = useMemo(() => {
		const critical: string[] = [];
		const optional: string[] = [];
		const orderSet = new Set<string>(sectionOrder);
		for (const [section, state] of Object.entries(editor.context.sectionStates)) {
			if (state !== 'empty') continue;
			// Skip sections excluded from sectionOrder — they are intentionally absent.
			if (section !== 'hero' && !orderSet.has(section)) continue;
			if (criticalSections.has(section)) critical.push(section);
			else optional.push(section);
		}
		return { critical, optional };
	}, [editor.context.sectionStates, criticalSections, sectionOrder]);

	const publishWarning = useMemo(() => {
		if (!editor.context.invitation.createdBy) {
			return 'No se puede publicar sin un propietario asignado a la invitación. Asigne un propietario antes de publicar.';
		}
		if (editor.context.contentSource === 'empty') return 'No hay contenido para publicar.';
		if (emptySectionsDetail.critical.length > 0) {
			const labels = emptySectionsDetail.critical
				.map((s) => EDITOR_SECTION_PRESENTATION[s]?.label ?? s)
				.join(', ');
			return `Secciones críticas vacías: ${labels}. Revise el contenido antes de publicar.`;
		}
		if (emptySectionsDetail.optional.length > 0) {
			return `${emptySectionsDetail.optional.length} sección(es) opcional(es) vacías. Puede publicar sin ellas.`;
		}
		if (!hasDraft && editor.context.contentSource !== 'draft') {
			return 'No hay cambios sin publicar. Guarde una sección primero.';
		}
		return null;
	}, [
		editor.context.invitation.createdBy,
		editor.context.contentSource,
		emptySectionsDetail,
		hasDraft,
	]);
	const publishWarningSections = useMemo(
		() =>
			uniqueSectionPresentation([
				...emptySectionsDetail.critical,
				...emptySectionsDetail.optional,
			]),
		[emptySectionsDetail],
	);

	const [savingAll, setSavingAll] = useState(false);

	const requestDiscardChanges = () => {
		if (dirty.size === 0) return;
		setConfirmation('discard');
	};

	const discardChanges = () => {
		setConfirmation(null);
		setContent(contentBaseline);
		setMetadata(metadataBaseline);
		setDirty(new Set());
		setErrors({});
		setSuccess({});
		setMetadataConflict(false);
	};

	const saveAllDirty = useCallback(async (): Promise<boolean> => {
		const dirtyArray = Array.from(dirty);
		if (dirtyArray.length === 0) return true;
		setSavingAll(true);
		setErrors({});
		setSuccess({});

		let allSucceeded = true;
		let nextSectionExpected: string | undefined;
		let nextMetadataExpected: string | undefined;
		const initialSectionExpected =
			editor.context.draftUpdatedAt ?? editor.context.invitation.updatedAt;
		const initialMetadataExpected = editor.context.invitation.updatedAt;

		for (const section of dirtyArray) {
			if (section === 'metadata') {
				const expected = nextMetadataExpected ?? initialMetadataExpected;
				const result = await saveMetadata(expected, false);
				if (!result) {
					allSucceeded = false;
					break;
				}
				nextMetadataExpected = result.updatedAt;
			} else {
				const sectionKey = section as InvitationEditorSectionKey;
				const expected = nextSectionExpected ?? initialSectionExpected;
				const result = await saveSection(sectionKey, expected, false);
				if (!result) {
					allSucceeded = false;
					break;
				}
				nextSectionExpected = result.draftUpdatedAt;
			}
		}

		setSavingAll(false);
		if (allSucceeded) refreshSavedPreview();
		return allSucceeded;
	}, [
		dirty,
		saveMetadata,
		saveSection,
		editor.context.draftUpdatedAt,
		editor.context.invitation.updatedAt,
		refreshSavedPreview,
	]);

	const previewUrl = buildPreviewUrl(
		invitationId,
		editor.context.draftUpdatedAt,
		false,
		undefined,
		previewVersion,
	);
	const backUrl = '/dashboard/invitaciones';
	const publishDisabled = useMemo(
		() =>
			editor.operation.type !== 'idle' ||
			savingAll ||
			dirty.size > 0 ||
			editor.context.draftStatus !== 'draft' ||
			editor.context.contentSource === 'empty' ||
			emptySectionsDetail.critical.length > 0 ||
			!editor.context.invitation.createdBy,
		[
			editor.operation.type,
			savingAll,
			dirty,
			editor.context.draftStatus,
			editor.context.contentSource,
			emptySectionsDetail.critical.length,
			editor.context.invitation.createdBy,
		],
	);

	const applyRestoredContext = (nextContext: InvitationEditorContextDTO, successKey: string) => {
		setContent(nextContext.content);
		setContentBaseline(nextContext.content);
		setDirty(new Set());
		setErrors({});
		setSuccess({ [successKey]: 'Se restauró la versión publicada en el borrador editable.' });
		refreshSavedPreview();
	};

	const restorePublished = async () => {
		setConfirmation(null);
		try {
			applyRestoredContext(await editor.restorePublished(), 'restore');
		} catch (error) {
			setErrors((current) => ({
				...current,
				restore: toErrorMessage(error, 'No se pudo restaurar la versión pública.'),
			}));
		}
	};

	const restoreSection = async (section: InvitationEditorSectionKey) => {
		setConfirmation(null);
		try {
			applyRestoredContext(await editor.restoreSection(section), section);
		} catch (error) {
			setErrors((current) => ({
				...current,
				[section]: toErrorMessage(error, 'No se pudo restaurar esta sección.'),
			}));
		}
	};

	/** Show restore only when the section has unpublished draft differences. */
	const sectionRestoreProps = useCallback(
		(section: InvitationEditorSectionKey, label: string) => {
			if (!editor.context.publication.hasPublishedContent) return {};
			const badge = sectionSource(
				section === 'messages' ? 'quote' : section === 'main' ? 'main' : section,
			);
			if (badge?.source !== 'draft') return {};
			return {
				onRestorePublished: () =>
					setConfirmation({ type: 'restore-section', section, label }),
				restoring: editor.operation.type === 'restoring',
			};
		},
		[editor.context.publication.hasPublishedContent, editor.operation.type, sectionSource],
	);

	const requestPreview = useCallback(() => {
		const isDesktop = window.matchMedia(
			`(min-width: ${EDITOR_SPLIT_BREAKPOINT + 1}px)`,
		).matches;
		if (isDesktop && previewPaneRef.current) {
			previewPaneRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
			previewPaneRef.current.focus({ preventScroll: true });
			return;
		}
		window.open(previewUrl, '_blank', 'noopener,noreferrer');
	}, [previewUrl]);

	const sharingPreviewContext = useMemo(() => {
		const resolvedEventTitle = metadata.title || DEFAULT_PREVIEW_CONTEXT.eventTitle;
		if (!content.hero?.date) {
			return { ...DEFAULT_PREVIEW_CONTEXT, eventTitle: resolvedEventTitle };
		}
		return {
			...DEFAULT_PREVIEW_CONTEXT,
			eventTitle: resolvedEventTitle,
			...buildShareMessageDateContext(
				content.hero.date,
				content.rsvp?.confirmationDeadline ?? null,
				resolvedEventTitle,
				new Date(),
			),
		};
	}, [metadata.title, content.hero?.date, content.rsvp?.confirmationDeadline]);

	const selectedDefinition = getEditorSectionById(selectedSection);
	const activeEditorCardId = selectedDefinition?.editorCardId ?? 'main';

	const pickerFieldUpdaters = useMemo(() => {
		return (ref: { type: 'uploaded'; assetId: string }) =>
			({
				'hero.backgroundImage': () => updateHero({ backgroundImage: ref }),
				'hero.backgroundImageDesktop': () => updateHero({ backgroundImageDesktop: ref }),
				'hero.backgroundImageMobile': () => updateHero({ backgroundImageMobile: ref }),
				'hero.portrait': () => updateHero({ portrait: ref }),
				'family.featuredImage': () => updateFamily({ featuredImage: ref }),
				'thankYou.image': () =>
					updateContent('thankYou', { ...messages.thankYou, image: ref }),
				'sharing.ogImage': () => updateContent('sharing', { ...sharing, ogImage: ref }),
			}) as Record<string, () => void>;
	}, [updateHero, updateFamily, updateContent, messages, sharing]);

	const handleAssetSelect = (assetId: string) => {
		const ref = { type: 'uploaded' as const, assetId };
		const updateLocationVenueById = (venueId: string) => {
			const venueIndex = (location.venues ?? []).findIndex((v) => v.id === venueId);
			if (venueIndex >= 0) {
				const updated = (location.venues ?? []).map((v, i) =>
					i === venueIndex ? { ...v, image: ref } : v,
				);
				updateLocation({ venues: updated });
			}
		};
		const updaters = pickerFieldUpdaters(ref);
		// Handle dynamic venue ID patterns: location.{id}.image
		const venueMatch = pickerField?.match(/^location\.(.+)\.image$/);
		if (venueMatch && pickerField && !updaters[pickerField]) {
			updateLocationVenueById(venueMatch[1]);
		} else if (pickerField) {
			updaters[pickerField]?.();
		}
		setPickerField(null);
	};

	return (
		<div className="invitation-editor">
			<EditorActionBar
				dirtyCount={dirty.size}
				savingAll={savingAll}
				publishing={editor.operation.type === 'publishing'}
				publishWarning={publishWarning}
				publishDisabled={publishDisabled}
				onSaveAll={saveAllDirty}
				onDiscard={requestDiscardChanges}
				onPublish={() => void requestPublicationConfirmation()}
				editUrl={backUrl}
				onPreviewRequest={requestPreview}
			/>
			<EditorHeaderBanner
				context={editor.context}
				metadata={metadata}
				noDraftWarning={noDraftWarning}
				publishWarning={publishWarning}
				publishWarningSections={publishWarningSections}
				showPublishSuccess={Boolean(success.publish) && confirmation !== 'publish'}
				publishedSlug={publishedSlug}
				onContinueEditing={() => setPublishedSlug(null)}
			/>

			<div className="invitation-editor__layout">
				<EditorSidebar
					activeSection={selectedSection}
					savingSection={
						editor.operation.type === 'saving-section' ? editor.operation.section : null
					}
					dirty={dirty}
					errors={errors}
					sectionSource={sectionSource}
					sectionOrder={sectionOrder}
					onSectionOrderChange={(value) => {
						updateContent('sectionOrder', value as DraftContent['sectionOrder']);
					}}
					getSectionHasContent={getSectionHasContent}
					onSelectSection={handleSelectSection}
				/>

				<main className="invitation-editor__content">
					<OrderDraftSource source={content.orderSource} />
					<SectionCard
						id="metadata"
						title="Datos de la invitación"
						description="Información administrativa, URL pública y seguimiento de producción."
						dirty={dirty.has('metadata')}
						error={errors.metadata}
						success={success.metadata}
						sourceBadge={undefined}
						visible={activeEditorCardId === 'metadata'}
						onRetry={metadataConflict ? () => window.location.reload() : undefined}
					>
						<MetadataSection
							value={metadata}
							onChange={(value) => {
								setMetadata(value);
								markDirty('metadata');
							}}
							onAssignOwner={requestAssignOwner}
						/>
					</SectionCard>

					<MainSectionEditor
						content={content}
						main={main}
						eventType={eventType}
						themeId={themeId}
						invitationId={invitationId}
						dirty={dirty.has('main')}
						error={errors.main}
						success={success.main}
						sourceBadge={sectionSource('main')}
						onUpdateContent={updateContent}
						onUpdateHero={updateHero}
						onOpenAssetPicker={setPickerField}
						assetLookupSlug={assetLookupSlug}
						assets={editorAssets}
						visible={activeEditorCardId === 'main'}
						{...sectionRestoreProps('main', 'Portada')}
					/>

					<FamilySectionEditor
						family={family}
						eventType={eventType}
						invitationId={invitationId}
						dirty={dirty.has('family')}
						error={errors.family}
						success={success.family}
						sourceBadge={sectionSource('family')}
						onUpdateFamily={updateFamily}
						onOpenAssetPicker={setPickerField}
						assetLookupSlug={assetLookupSlug}
						assets={editorAssets}
						visible={activeEditorCardId === 'family'}
						{...sectionRestoreProps('family', 'Familia')}
					/>

					<LocationSectionEditor
						location={locationWithTiming}
						dirty={dirty.has('location')}
						error={errors.location}
						success={success.location}
						sourceBadge={sectionSource('location')}
						onUpdateLocation={updateLocation}
						onOpenAssetPicker={setPickerField}
						assetLookupSlug={assetLookupSlug}
						assets={editorAssets}
						visible={activeEditorCardId === 'location'}
						{...sectionRestoreProps('location', 'Fecha y ubicaciones')}
					/>

					<CountdownSectionEditor
						value={countdown}
						localDateTime={content.eventTiming?.localDateTime}
						heroDate={main.date}
						onChange={updateCountdown}
						dirty={dirty.has('countdown')}
						error={errors.countdown}
						success={success.countdown}
						sourceBadge={sectionSource('countdown')}
						visible={activeEditorCardId === 'countdown'}
						{...sectionRestoreProps('countdown', 'Cuenta regresiva')}
					/>

					<SectionCard
						id="itinerary"
						title="Programa"
						description="Orden y horario de actividades."
						dirty={dirty.has('itinerary')}
						error={errors.itinerary}
						success={success.itinerary}
						sourceBadge={sectionSource('itinerary')}
						visible={activeEditorCardId === 'itinerary'}
						{...sectionRestoreProps('itinerary', 'Programa')}
					>
						<ItineraryEditor
							value={content.itinerary ?? { items: [] }}
							onChange={(value) => updateContent('itinerary', value)}
						/>
					</SectionCard>

					<RsvpSectionEditor
						value={rsvp}
						onChange={updateRsvp}
						onChangeResponseMessage={updateRsvpResponseMessage}
						dirty={dirty.has('rsvp')}
						error={errors.rsvp}
						success={success.rsvp}
						sourceBadge={sectionSource('rsvp')}
						visible={activeEditorCardId === 'rsvp'}
						{...sectionRestoreProps('rsvp', 'Confirmación de asistencia')}
					/>

					<MusicSectionEditor
						value={music}
						onChange={(next) => updateContent('music', next)}
						dirty={dirty.has('music')}
						error={errors.music}
						success={success.music}
						sourceBadge={sectionSource('music')}
						visible={activeEditorCardId === 'music'}
						{...sectionRestoreProps('music', 'Música')}
					/>

					<EnvelopeSectionEditor
						value={envelope}
						onChange={(patch) => updateContent('envelope', { ...envelope, ...patch })}
						dirty={dirty.has('envelope')}
						error={errors.envelope}
						success={success.envelope}
						sourceBadge={sectionSource('envelope')}
						visible={activeEditorCardId === 'envelope'}
						supportsSealColor={supportsSealColorOptions}
						{...sectionRestoreProps('envelope', 'Sobre / apertura')}
					/>

					<GiftsSectionEditor
						value={gifts}
						onChange={(patch) =>
							updateContent('gifts', {
								...gifts,
								...patch,
							} as Record<string, unknown>)
						}
						onUpdateItem={updateGiftItem}
						dirty={dirty.has('gifts')}
						error={errors.gifts}
						success={success.gifts}
						sourceBadge={sectionSource('gifts')}
						visible={activeEditorCardId === 'gifts'}
						{...sectionRestoreProps('gifts', 'Mesa de regalos')}
					/>

					<MessagesSectionEditor
						quote={messages.quote}
						thankYou={messages.thankYou}
						eventType={eventType}
						invitationId={invitationId}
						assetLookupSlug={assetLookupSlug}
						assets={editorAssets}
						dirty={dirty.has('messages')}
						error={errors.messages}
						success={success.messages}
						quoteSourceBadge={sectionSource('quote')}
						thankYouSourceBadge={sectionSource('thankYou')}
						activeEditorCardId={activeEditorCardId}
						restoreProps={sectionRestoreProps('messages', 'Frase y agradecimiento')}
						onUpdateQuote={(next) => updateContent('quote', next)}
						onUpdateThankYou={(next) => updateContent('thankYou', next)}
						onOpenThankYouImagePicker={() => setPickerField('thankYou.image')}
					/>

					<SectionCard
						id="gallery"
						title="Galería"
						description="Fotografías, orden, pies de foto y punto focal. Se guardan juntas."
						dirty={dirty.has('gallery')}
						error={errors.gallery}
						success={success.gallery}
						sourceBadge={sectionSource('gallery')}
						visible={activeEditorCardId === 'gallery'}
						{...sectionRestoreProps('gallery', 'Galería')}
					>
						<GalleryEditor
							value={content.gallery ?? { items: [] }}
							assetLookupSlug={assetLookupSlug}
							variant={content.gallery?.variant}
							invitationId={invitationId}
							onChange={(value) => updateContent('gallery', value)}
							photoNotes={photoNotes}
							onPhotoNotesChange={(value) => updateContent('photoNotes', value)}
							onSavePhotoNotes={() => void saveSection('photoNotes')}
							photoNotesDirty={dirty.has('photoNotes')}
							savingPhotoNotes={
								editor.operation.type === 'saving-section' &&
								editor.operation.section === 'photoNotes'
							}
							assets={editorAssets}
						/>
					</SectionCard>

					<SectionCard
						id="publication"
						title="Publicación"
						description="Versión vigente, restauración y salud del evento RSVP."
						dirty={dirty.has('publication')}
						error={errors.publication}
						success={success.publication}
						sourceBadge={sectionSource('publication')}
						visible={activeEditorCardId === 'publication'}
					>
						<PublicationSection
							context={editor.context}
							reconciling={editor.operation.type === 'reconciling'}
							onReconcile={() => void editor.reconcileRsvp()}
							restoring={editor.operation.type === 'restoring'}
							onRestorePublished={() => setConfirmation('restore')}
						/>
						{errors.restore && (
							<p className="invitation-editor__error">{errors.restore}</p>
						)}
						{success.restore && (
							<p className="invitation-editor__success">{success.restore}</p>
						)}
					</SectionCard>

					<SharingSectionEditor
						value={sharing}
						onChange={(patch) => updateContent('sharing', { ...sharing, ...patch })}
						previewContext={sharingPreviewContext}
						resetConfirm={sharingResetConfirm}
						dirty={dirty.has('sharing')}
						error={errors.sharing}
						success={success.sharing}
						sourceBadge={sectionSource('sharing')}
						visible={activeEditorCardId === 'sharing'}
						assetLookupSlug={assetLookupSlug}
						assets={editorAssets}
						onOpenAssetPicker={() => setPickerField('sharing.ogImage')}
						{...sectionRestoreProps('sharing', 'Plantillas de mensaje')}
					/>

					<SectionCard
						id="assetLibrary"
						title="Biblioteca de imágenes"
						description="Administra las imágenes subidas para esta invitación."
						dirty={false}
						visible={activeEditorCardId === 'assetLibrary'}
					>
						<AssetLibraryPanel invitationId={invitationId} />
					</SectionCard>

					<SectionCard
						id="personalizedAccess"
						title="Acceso personalizado"
						description="Estado informativo del acceso personalizado de invitados."
						dirty={false}
						visible={activeEditorCardId === 'personalizedAccess'}
					>
						<p className="invitation-editor__helper-text">
							El acceso personalizado se controla desde los enlaces e invitados. No
							tiene contenido editable como una sección pública normal.
						</p>
					</SectionCard>
				</main>
				<EditorPreviewPane
					paneRef={previewPaneRef}
					invitationId={invitationId}
					hasUnsavedChanges={dirty.size > 0}
					draftRevision={editor.context.draftUpdatedAt}
					previewVersion={previewVersion}
					previewHash={previewHash}
					onReload={refreshSavedPreview}
				/>
			</div>
			<EditorConfirmationModals
				confirmation={confirmation}
				operationType={editor.operation.type}
				previewUrl={previewUrl}
				publicationPreflight={publicationPreflight}
				publicationFeedback={publicationFeedback}
				onCancel={() => setConfirmation(null)}
				onAssignOwner={() => void assignOwner()}
				onDiscardChanges={discardChanges}
				onRestorePublished={() => void restorePublished()}
				onRestoreSection={(section) => void restoreSection(section)}
				onClosePublication={closePublicationConfirmation}
				onConfirmPublication={confirmPublicationAction}
			/>
			{pickerField && (
				<AssetPicker
					invitationId={invitationId}
					onSelect={handleAssetSelect}
					onClose={() => setPickerField(null)}
				/>
			)}
		</div>
	);
}
