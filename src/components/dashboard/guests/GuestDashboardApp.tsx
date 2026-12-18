import React, { lazy, Suspense, useCallback, useMemo, useRef, useState } from 'react';
import { ErrorBoundary } from '@/components/dashboard/ErrorBoundary';
import GuestDashboardHeader from '@/components/dashboard/guests/GuestDashboardHeader';
import {
	GuestListFeedback,
	GuestLoadError,
	GuestOverviewSkeleton,
} from '@/components/dashboard/guests/GuestDashboardStates';
import GuestRsvpDeadlineEditor from '@/components/dashboard/guests/GuestRsvpDeadlineEditor';
import type { DashboardRsvpWindow } from '@/interfaces/dashboard/guest.interface';
import GuestDeleteConfirmModal from '@/components/dashboard/guests/GuestDeleteConfirmModal';
import GuestDetailSheet from '@/components/dashboard/guests/GuestDetailSheet';
import GuestBatchConfirm from '@/components/dashboard/guests/GuestBatchConfirm';
import GuestSelectionBar from '@/components/dashboard/guests/GuestSelectionBar';
import GuestFilters from '@/components/dashboard/guests/GuestFilters';
import GuestDashboardSummary from '@/components/dashboard/guests/GuestDashboardSummary';
import GuestFormModal from '@/components/dashboard/guests/GuestFormModal';
import GuestMobileDock from '@/components/dashboard/guests/GuestMobileDock';
import GuestTable from '@/components/dashboard/guests/GuestTable';
import GuestListControls from '@/components/dashboard/guests/GuestListControls';
import { useGuestListFilters } from '@/components/dashboard/guests/use-guest-list-filters';
import { useGuestListView } from '@/components/dashboard/guests/use-guest-list-view';
import { useGuestChangeNotice } from '@/components/dashboard/guests/use-guest-change-notice';
import { useGuestBatchSelection } from '@/components/dashboard/guests/use-guest-batch-selection';
import ImportMagic from '@/components/dashboard/guests/ImportMagic';
import SendInvitationModal from '@/components/dashboard/guests/SendInvitationModal';
import ShareMessagesModal from '@/components/dashboard/guests/ShareMessagesModal';
import GuestToolbarActions from '@/components/dashboard/guests/GuestToolbarActions';
import Toast from '@/components/dashboard/guests/Toast';
import {
	buildGuestGroupScope,
	computeGroupMetrics,
	computeGuestSummary,
	getBatchCandidates,
	getGuestInviteUrl,
	recordGuestMessageRead,
} from '@/components/dashboard/guests/guest-presenter';
import { useGuestMessageWall } from '@/components/dashboard/guests/use-guest-message-wall';
import { guestsApi } from '@/lib/dashboard/guests-api';
import { useGuestDashboardActions } from '@/components/dashboard/guests/use-guest-dashboard-actions';
import { useGuestDashboardRealtime } from '@/components/dashboard/guests/use-guest-dashboard-realtime';
import {
	getReminderEligibleGuests,
	shouldShowReminderCta,
} from '@/components/dashboard/guests/reminder-eligibility';
import { useGuestMemoriesReminder } from '@/components/dashboard/guests/use-guest-memories-reminder';
import GuestMemoriesCta from '@/components/dashboard/guests/GuestMemoriesCta';
import GuestDoorAccessCard from '@/components/dashboard/guests/GuestDoorAccessCard';
import type { ShareFlowMode } from '@/components/dashboard/guests/guest-presenter';
import type {
	ReminderSettings,
	ShareMessagesConfig,
} from '@/lib/rsvp/services/shared/share-message-defaults';
import type { ShareMessageDateContext } from '@/lib/rsvp/services/shared/share-message-date';
import { useShortcuts } from '@/hooks/use-shortcuts';
import '@/styles/dashboard/_guests.scss';

/** Loaded on request: it brings the QR generator, which no other part of the list needs. */
const GuestCardQrPrint = lazy(() => import('@/components/dashboard/guests/GuestCardQrPrint'));

interface GuestDashboardAppProps {
	initialEventId: string;
}

const SEND_FLOW_MODES = {
	invitation: 'pending-invitation',
	reminder: 'pending-reminder',
	memories: 'pending-memories',
} as const satisfies Record<string, ShareFlowMode>;

function s(count: number) {
	return count !== 1 ? 's' : '';
}

/** Days left plus who the reminder reaches, phrased for the configured audience. */
function formatReminderHint(
	dateContext: ShareMessageDateContext,
	audience: ReminderSettings['audience'],
	count: number,
): string | null {
	if (dateContext.rawDaysUntilEvent === null) return null;
	const days = `Faltan ${dateContext.daysUntilEvent} día${s(dateContext.rawDaysUntilEvent)}`;
	return audience === 'unconfirmed'
		? `${days} para el evento`
		: `${days} · ${count} invitado${s(count)} activo${s(count)} con invitación enviada`;
}

function renderDeadlineEditor(
	eventId: string | null | undefined,
	rsvpWindow: DashboardRsvpWindow | null,
	onSaved: () => unknown,
): React.ReactNode {
	if (!rsvpWindow || !eventId) return undefined;
	return (
		<GuestRsvpDeadlineEditor
			key={`${eventId}:${rsvpWindow.deadline ?? ''}`}
			eventId={eventId}
			window={rsvpWindow}
			onSaved={() => void onSaved()}
		/>
	);
}

const GuestDashboardApp: React.FC<GuestDashboardAppProps> = ({ initialEventId }) => {
	const [detailGuestId, setDetailGuestId] = useState<string | null>(null);
	const [shareMessagesModalOpen, setShareMessagesModalOpen] = useState(false);
	const [cardQrOpen, setCardQrOpen] = useState(false);
	const [listView, setListView] = useGuestListView();
	const searchInputRef = useRef<HTMLInputElement>(null);
	const {
		error,
		eventId,
		engagement,
		hostEvents,
		inviteBaseUrl,
		items,
		loading,
		loadGuests,
		memoriesReminder,
		reminderSettings,
		rsvpWindow,
		setEventId,
		setItems,
		setReminderSettings,
		setShareTemplates,
		shareTemplates,
		shareDateContext,
	} = useGuestDashboardRealtime({ initialEventId });
	const currentEvent = hostEvents.find((e) => e.id === eventId);
	const currentEventTitle = currentEvent?.title ?? '';
	const isBrandingRemovalEligible = Boolean(currentEvent?.brandingRemovalEnabled);
	const { notice: changeNotice, dismissNotice } = useGuestChangeNotice(eventId, items);

	const reminderEligibleGuests = useMemo(
		() => getReminderEligibleGuests(items, reminderSettings.audience),
		[items, reminderSettings.audience],
	);

	const eligibleGuestIds = useMemo(
		() => new Set(reminderEligibleGuests.map((g) => g.guestId)),
		[reminderEligibleGuests],
	);

	const handleReminderSent = useCallback(
		async (guestId: string) => {
			let previousValue: string | null | undefined;
			setItems((prev) => {
				const target = prev.find((g) => g.guestId === guestId);
				previousValue = target?.lastReminderSentAt;
				return prev.map((item) =>
					item.guestId === guestId
						? { ...item, lastReminderSentAt: new Date().toISOString() }
						: item,
				);
			});
			try {
				await guestsApi.recordReminderSent(guestId);
			} catch {
				setItems((prev) =>
					prev.map((item) =>
						item.guestId === guestId
							? { ...item, lastReminderSentAt: previousValue }
							: item,
					),
				);
			}
		},
		[setItems],
	);

	const handleCheckInsChanged = useCallback(
		(guestId: string, checkedInCount: number) => {
			setItems((prev) =>
				prev.map((item) => (item.guestId === guestId ? { ...item, checkedInCount } : item)),
			);
		},
		[setItems],
	);

	const memories = useGuestMemoriesReminder({
		items,
		memoriesReminder,
		shareDateContext,
		setItems,
	});

	// Always the whole event: search and filters only narrow the list below.
	// Test guests stay in the list but never count toward the event overview.
	const countedItems = useMemo(() => items.filter((item) => !item.isTest), [items]);
	const summary = useMemo(() => computeGuestSummary(countedItems), [countedItems]);
	// Resolved from live items so the sheet follows edits and closes when the guest is removed.
	const detailGuest = items.find((item) => item.guestId === detailGuestId);

	const showReminderCta = useMemo(
		() => shouldShowReminderCta(shareDateContext, reminderSettings, eligibleGuestIds.size),
		[shareDateContext, reminderSettings, eligibleGuestIds.size],
	);

	const reminderHint = showReminderCta
		? formatReminderHint(shareDateContext, reminderSettings.audience, eligibleGuestIds.size)
		: null;

	const {
		search,
		setSearch,
		group,
		setGroup,
		reviewFilter,
		setReviewFilter,
		visibleItems,
		isFiltered,
		clearFilters,
	} = useGuestListFilters(items, eligibleGuestIds);
	const groupMetrics = useMemo(() => computeGroupMetrics(countedItems), [countedItems]);
	// With a group selected, the next step speaks for that group only.
	const groupScope = useMemo(() => {
		const scope = buildGuestGroupScope(items, group, eligibleGuestIds);
		if (!scope) return null;
		return { ...scope, reminderCount: showReminderCta ? scope.reminderCount : 0 };
	}, [items, group, eligibleGuestIds, showReminderCta]);
	const isInitialLoad = loading && items.length === 0 && !error;
	const showOverview = !isInitialLoad && !error;

	const {
		batchFlowKind,
		celebratingGuestId,
		closeDeleteConfirm,
		closeModal,
		deleteConfirmOpen,
		editFirstGuestShortcut,
		editingGuest,
		guestToDelete,
		handleAdvanceFromGuest,
		handleDeleteConfirm,
		handleExport,
		handleImport,
		handleImportUpdate,
		handleMarkShared,
		handlePostpone,
		handleRevertShared,
		handleSaveInvitation,
		handleSubmit,
		handleToggleBrandingRemoval,
		handleUpdateGroups,
		importModalOpen,
		isNextActionActive,
		modalMode,
		modalOpen,
		notification,
		openCreateModal,
		openEditModal,
		openImportModal,
		openNextGeneratedGuest,
		openNextReminderGuest,
		openNextMemoriesGuest,
		openBatchForGuests,
		pendingGuests,
		queueGuestIds,
		requestDelete,
		setImportModalOpen,
		setNotification,
	} = useGuestDashboardActions({
		eventId,
		items,
		loadGuests,
		setItems,
		reminderSettings,
	});

	const handleSaveShareTemplates = (result: {
		shareTemplates: ShareMessagesConfig;
		reminderSettings: typeof reminderSettings;
	}) => {
		setShareMessagesModalOpen(false);
		setShareTemplates(result.shareTemplates);
		setReminderSettings(result.reminderSettings);
		setNotification({
			message: 'Mensajes guardados correctamente.',
			type: 'success',
		});
	};

	function renderModals() {
		if (importModalOpen) {
			return (
				<ImportMagic
					eventId={eventId}
					existingGuests={items}
					onImport={handleImport}
					onUpdate={handleImportUpdate}
					onClose={() => setImportModalOpen(false)}
				/>
			);
		}
		if (deleteConfirmOpen) {
			return (
				<GuestDeleteConfirmModal
					guestToDelete={guestToDelete}
					onClose={closeDeleteConfirm}
					onConfirm={handleDeleteConfirm}
				/>
			);
		}
		if (modalOpen && modalMode === 'send-pending') {
			const isMemoriesFlow = batchFlowKind === 'memories';
			const queueSources = {
				invitation: pendingGuests,
				reminder: reminderEligibleGuests,
				memories: memories.eligibleGuests,
			};
			// The photo request links to the event's photo space, not the guest's invitation.
			const guestInviteUrl = editingGuest
				? getGuestInviteUrl(editingGuest, inviteBaseUrl)
				: '';
			const queuedGuests = queueGuestIds
				? getBatchCandidates(items, batchFlowKind, queueGuestIds)
				: null;
			return (
				<SendInvitationModal
					key={editingGuest?.guestId ?? 'empty'}
					guest={editingGuest}
					pendingGuests={queuedGuests ?? queueSources[batchFlowKind]}
					inviteUrl={isMemoriesFlow ? memories.url : guestInviteUrl}
					onClose={closeModal}
					onSave={handleSaveInvitation}
					onMarkShared={handleMarkShared}
					onReminderSent={isMemoriesFlow ? memories.handleSent : handleReminderSent}
					memoriesTemplate={memories.template}
					onAdvanceFromGuest={handleAdvanceFromGuest}
					onPostponeGuest={handlePostpone}
					templates={shareTemplates}
					shareDateContext={shareDateContext}
					eventTitle={currentEventTitle}
					mode={SEND_FLOW_MODES[batchFlowKind]}
				/>
			);
		}
		if (modalOpen && (modalMode === 'create' || modalMode === 'edit')) {
			return (
				<GuestFormModal
					open={modalOpen}
					mode={modalMode}
					initialGuest={editingGuest}
					isInvitationFactory={isNextActionActive}
					onClose={closeModal}
					onPostpone={handlePostpone}
					onSubmit={(payload, stayOpen) => handleSubmit(payload, stayOpen)}
				/>
			);
		}
		if (shareMessagesModalOpen && currentEvent) {
			return (
				<ShareMessagesModal
					eventId={eventId}
					eventTitle={currentEvent.title}
					eventType={currentEvent.eventType}
					initialTemplates={shareTemplates}
					initialReminderSettings={reminderSettings}
					shareDateContext={shareDateContext}
					onClose={() => setShareMessagesModalOpen(false)}
					onSave={handleSaveShareTemplates}
				/>
			);
		}
		if (cardQrOpen) {
			return (
				<Suspense fallback={null}>
					<GuestCardQrPrint
						guests={items}
						inviteBaseUrl={inviteBaseUrl}
						onClose={() => setCardQrOpen(false)}
					/>
				</Suspense>
			);
		}
		return null;
	}
	const modals = renderModals();

	const batchSelection = useGuestBatchSelection({
		items,
		pendingGuests,
		reminderEligibleGuests,
		openBatchForGuests,
		openNextGeneratedGuest,
		openNextReminderGuest: () => openNextReminderGuest(reminderSettings.audience),
	});

	useShortcuts(
		{
			'/': () => searchInputRef.current?.focus(),
			n: openCreateModal,
			e: editFirstGuestShortcut,
			escape: () => {
				closeModal();
				closeDeleteConfirm();
				setImportModalOpen(false);
			},
		},
		!modalOpen && !deleteConfirmOpen && !importModalOpen,
	);
	const messages = useGuestMessageWall(
		items,
		eventId,
		reviewFilter,
		batchSelection.selectionMode,
	);
	const { messageWall } = messages;

	return (
		<ErrorBoundary>
			<section className="dashboard-guests">
				<GuestDashboardHeader
					eventId={eventId}
					hostEvents={hostEvents}
					onEventChange={setEventId}
				/>

				{error && <GuestLoadError message={error} onRetry={loadGuests} />}

				{isInitialLoad && <GuestOverviewSkeleton />}
				<GuestDashboardSummary
					showOverview={showOverview}
					overview={{
						summary,
						activeFilter: reviewFilter,
						onFilterChange: setReviewFilter,
						reminderCount: showReminderCta ? eligibleGuestIds.size : 0,
						reminderHint,
						rsvpDeadline: shareDateContext.rsvpDeadline,
						deadlineEditor: renderDeadlineEditor(eventId, rsvpWindow, loadGuests),
						eventTitle: currentEventTitle,
						engagement,
						nextStepScope: groupScope ?? undefined,
						onRemind: () =>
							batchSelection.requestBatch(
								'reminder',
								groupScope?.reminderIds ?? null,
							),
						onSendPending: () =>
							batchSelection.requestBatch(
								'invitation',
								groupScope?.toSendIds ?? null,
							),
					}}
					groupMetrics={groupMetrics}
					activeGroup={group}
					onSelectGroup={setGroup}
					messageCount={messages.messageCount}
					newMessageCount={messages.newMessageCount}
				/>

				{showOverview && (
					<GuestMemoriesCta
						show={memories.showCta}
						pendingCount={memories.eligibleGuests.length}
						onStart={openNextMemoriesGuest}
					/>
				)}

				<GuestDoorAccessCard
					show={showOverview}
					eventId={eventId}
					eventTitle={currentEventTitle}
					guests={items}
				/>

				<GuestFilters
					searchInputRef={searchInputRef}
					search={search}
					group={group}
					groupMetrics={groupMetrics}
					totalInvitations={items.length}
					onSearchChange={setSearch}
					onGroupChange={setGroup}
					actions={
						<GuestToolbarActions
							hasGuests={items.length > 0}
							messageWall={messageWall}
							selectionMode={batchSelection.selectionMode}
							listView={listView}
							onListViewChange={setListView}
							onCreate={openCreateModal}
							onExport={handleExport}
							onImport={openImportModal}
							onRefresh={loadGuests}
							onShareMessages={() => setShareMessagesModalOpen(true)}
							onStartSelection={batchSelection.startSelection}
							onPrintCardQr={() => setCardQrOpen(true)}
						/>
					}
				/>

				<GuestListControls
					changeNotice={changeNotice}
					onDismissNotice={dismissNotice}
					activeFilterLabel={messages.activeFilterLabel}
					onClearFilter={() => setReviewFilter('all')}
				/>

				<GuestListFeedback
					hidden={messageWall}
					total={items.length}
					visible={visibleItems.length}
					filtered={isFiltered}
					onClear={clearFilters}
				/>

				<GuestTable
					items={visibleItems}
					inviteBaseUrl={inviteBaseUrl}
					eventTitle={currentEventTitle}
					shareTemplates={shareTemplates}
					shareDateContext={shareDateContext}
					celebratingGuestId={celebratingGuestId}
					selectedGuestId={detailGuestId}
					reminderMode={showReminderCta}
					eligibleGuestIds={eligibleGuestIds}
					onReminderSent={handleReminderSent}
					onMarkShared={handleMarkShared}
					onSaveGuest={handleSaveInvitation}
					view={listView}
					onOpenDetails={(item) => {
						recordGuestMessageRead(item);
						setDetailGuestId(item.guestId);
					}}
					selection={batchSelection.tableSelection}
					messageWall={messageWall}
					onCloseMessageWall={() => setReviewFilter('all')}
					messagesSeenAt={messages.seenAt}
					onMessagesSeen={messages.markSeen}
					onRequestBatch={batchSelection.requestBatch}
				/>

				{detailGuest && (
					<GuestDetailSheet
						item={detailGuest}
						inviteUrl={getGuestInviteUrl(detailGuest, inviteBaseUrl)}
						eventTitle={currentEventTitle}
						shareTemplates={shareTemplates}
						shareDateContext={shareDateContext}
						reminderMode={showReminderCta}
						isReminderEligible={eligibleGuestIds.has(detailGuest.guestId)}
						onReminderSent={handleReminderSent}
						onClose={() => setDetailGuestId(null)}
						onEdit={openEditModal}
						onDelete={requestDelete}
						onMarkShared={handleMarkShared}
						onRevertShared={handleRevertShared}
						onUpdateGroups={handleUpdateGroups}
						isBrandingRemovalEligible={isBrandingRemovalEligible}
						onToggleBrandingRemoval={handleToggleBrandingRemoval}
						onSaveGuest={handleSaveInvitation}
						onCheckInsChanged={handleCheckInsChanged}
					/>
				)}

				{modals}
				{batchSelection.batchRequest && batchSelection.batchGuests.length > 0 && (
					<GuestBatchConfirm
						kind={batchSelection.batchRequest.kind}
						guests={batchSelection.batchGuests}
						onConfirm={batchSelection.confirmBatch}
						onClose={batchSelection.cancelBatch}
					/>
				)}
				{notification && (
					<Toast
						message={notification.message}
						type={notification.type}
						onClose={() => setNotification(null)}
					/>
				)}

				{batchSelection.selectionMode ? (
					<GuestSelectionBar
						selectedCount={batchSelection.selectedIds.size}
						totalCount={visibleItems.length}
						sendCount={batchSelection.selectedSendCount}
						remindCount={batchSelection.selectedRemindCount}
						onSelectAll={() =>
							batchSelection.selectGuests(visibleItems.map((item) => item.guestId))
						}
						onClearSelection={() => batchSelection.selectGuests([])}
						onSend={() =>
							batchSelection.requestBatch('invitation', batchSelection.selectedIds)
						}
						onRemind={() =>
							batchSelection.requestBatch('reminder', batchSelection.selectedIds)
						}
						onFinish={batchSelection.finishSelection}
					/>
				) : (
					<GuestMobileDock
						loading={loading}
						hasPendingGenerated={pendingGuests.length > 0}
						pendingCount={pendingGuests.length}
						hasReminderCta={showReminderCta}
						reminderCount={eligibleGuestIds.size}
						createDisabled={!eventId}
						onCreate={openCreateModal}
						onOpenNextAction={() => batchSelection.requestBatch('invitation', null)}
						onOpenReminder={() => batchSelection.requestBatch('reminder', null)}
					/>
				)}
			</section>
		</ErrorBoundary>
	);
};

export default GuestDashboardApp;
