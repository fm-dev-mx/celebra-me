import { buildPublicInvitationPath } from '@/utils/invitation-link';
import WorkflowControls from '@/components/dashboard/intake/WorkflowControls';
import '@/styles/dashboard/_invitation-workflow.scss';
import type { FC } from 'react';
import { useMemo, useState, useCallback, useEffect } from 'react';
import { useInvitationAdmin } from '@/hooks/use-invitation-admin';
import StatusBadge from '@/components/dashboard/StatusBadge';
import EmptyState from '@/components/dashboard/EmptyState';
import OverflowMenu from '@/components/dashboard/intake/OverflowMenu';
import ConfirmModal from '@/components/dashboard/intake/ConfirmModal';
import { invitationOrderHref } from '@/lib/commercial/client-view';
import { classifyInvitationDate } from '@/lib/intake/invitation-validity';
import type { InvitationListItemDTO as InvitationDTO } from '@/lib/dashboard/dto/intake';
import { resolveDisplayInfo, hasInconsistency } from '@/lib/intake/display-status';
import { getPublicSlug } from '@/lib/intake/slug';
import { toErrorMessage } from '@/lib/rsvp/core/errors';
import { adminApi } from '@/lib/dashboard/admin-api';
import InvitationAccessBadges from '@/components/dashboard/intake/InvitationAccessBadges';
import {
	INVITATION_ACCESS_ACTION_COPY,
	availableAccessActions,
	buildAccessCommand,
	type InvitationAccessAction,
} from '@/components/dashboard/intake/invitation-access-actions';

type FilterTab =
	| 'work_in_progress'
	| 'upcoming'
	| 'past'
	| 'unknown'
	| 'all'
	| 'drafts'
	| 'published'
	| 'archived'
	| 'needs_attention'
	| 'unpaid'
	| 'disabled';

const FILTER_TABS: Array<{
	key: FilterTab;
	label: string;
	match: (invitation: InvitationDTO) => boolean;
	isPrimary: boolean;
}> = [
	{
		key: 'work_in_progress',
		label: 'En proceso',
		match: (i) => !i.archivedAt && i.workflow?.workStatus === 'in_progress',
		isPrimary: true,
	},
	{
		key: 'upcoming',
		label: 'Vigentes',
		match: (i) => !i.archivedAt && i.validity === 'upcoming',
		isPrimary: true,
	},
	{
		key: 'past',
		label: 'Pasadas',
		match: (i) => !i.archivedAt && i.validity === 'past',
		isPrimary: false,
	},
	{
		key: 'unknown',
		label: 'Fecha por verificar',
		match: (i) => !i.archivedAt && i.validity === 'unknown',
		isPrimary: false,
	},
	{ key: 'all', label: 'Todas', match: (invitation) => !invitation.archivedAt, isPrimary: true },
	{
		key: 'drafts',
		label: 'Borradores',
		match: (invitation) => invitation.status === 'draft' && !invitation.archivedAt,
		isPrimary: true,
	},
	{
		key: 'published',
		label: 'Publicadas',
		match: (invitation) => invitation.status === 'published' && !invitation.archivedAt,
		isPrimary: true,
	},
	{
		key: 'archived',
		label: 'Archivadas',
		match: (invitation) => Boolean(invitation.archivedAt),
		isPrimary: false,
	},
	{
		key: 'needs_attention',
		label: 'Requieren atención',
		match: (invitation) => hasInconsistency(invitation) && !invitation.archivedAt,
		isPrimary: false,
	},
	{
		key: 'unpaid',
		label: 'Pago pendiente',
		match: (invitation) =>
			!invitation.archivedAt && invitation.access?.paymentStatus === 'unpaid',
		isPrimary: false,
	},
	{
		key: 'disabled',
		label: 'Deshabilitadas',
		match: (invitation) =>
			!invitation.archivedAt && invitation.access?.publicAccess === 'disabled',
		isPrimary: false,
	},
];

function publicUrl(invitation: InvitationDTO): string | null {
	if (!invitation.published) return null;
	return buildPublicInvitationPath(invitation.eventType, getPublicSlug(invitation));
}

function relativeDate(dateStr: string): string {
	const date = new Date(dateStr);
	const now = new Date();
	const diffMs = now.getTime() - date.getTime();
	const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

	if (diffDays === 0) return 'Hoy';
	if (diffDays === 1) return 'Ayer';
	if (diffDays < 7) return `Hace ${diffDays} días`;
	if (diffDays < 30) return `Hace ${Math.floor(diffDays / 7)} sem`;
	return date.toLocaleDateString('es-MX');
}

interface InvitationTableRowProps {
	invitation: InvitationDTO;
	canReviewManually: boolean;
	onUpdated: () => Promise<void>;
	onArchive: (invitation: InvitationDTO) => void;
	onRestore: (invitation: InvitationDTO) => void;
	onPermanentDelete: (invitation: InvitationDTO) => void;
	onAccessAction: (invitation: InvitationDTO, action: InvitationAccessAction) => void;
}

const InvitationTableRow: FC<InvitationTableRowProps> = ({
	invitation,
	canReviewManually,
	onUpdated,
	onArchive,
	onRestore,
	onPermanentDelete,
	onAccessAction,
}) => {
	const displayInfo = resolveDisplayInfo(invitation);
	const publishedUrl = publicUrl(invitation);
	const isActive = !invitation.archivedAt;
	const accessActions =
		isActive && invitation.kind === 'client' && invitation.access
			? availableAccessActions(invitation.access)
			: [];

	const copyPublicLink = useCallback(() => {
		if (publishedUrl) {
			void navigator.clipboard.writeText(`${window.location.origin}${publishedUrl}`);
		}
	}, [publishedUrl]);

	return (
		<tr>
			<td className="intake-list__cell-title">
				<a href={invitation.internalEditUrl} className="intake-list__title-link">
					{invitation.title}
				</a>
				<div className="intake-list__event-date">
					{invitation.eventDate
						? `${invitation.eventDate.split('-').reverse().join('/')} - ${invitation.validity === 'past' ? 'Pasada' : 'Vigente'}`
						: 'Fecha por verificar'}
				</div>
			</td>
			<td className="intake-list__cell-client">{invitation.clientName || '\u2014'}</td>
			<td className="intake-list__cell-status">
				<WorkflowControls
					invitation={invitation}
					canReviewManually={canReviewManually}
					onUpdated={onUpdated}
				/>
				<div className="intake-list__status-group">
					<StatusBadge variant={displayInfo.variant} label={displayInfo.label} />
					{displayInfo.warning && (
						<span className="intake-list__status-warning" title={displayInfo.warning}>
							⚠
						</span>
					)}
					{invitation.access && <InvitationAccessBadges access={invitation.access} />}
				</div>
			</td>
			<td
				className="intake-list__cell-date"
				title={new Date(invitation.updatedAt).toLocaleString('es-MX')}
			>
				{relativeDate(invitation.updatedAt)}
			</td>
			<td className="intake-list__cell-actions">
				<div className="intake-list__action-group">
					{isActive && (
						<a href={invitation.internalEditUrl} className="intake-list__action-edit">
							Editar
						</a>
					)}
					{publishedUrl && isActive && (
						<a
							href={publishedUrl}
							target="_blank"
							rel="noopener noreferrer"
							className="intake-list__action-view"
						>
							Vista
						</a>
					)}
					<OverflowMenu
						items={[
							{
								label: 'Copiar enlace público',
								hidden: !publishedUrl || !isActive,
								onClick: copyPublicLink,
							},
							{
								label: 'Detalle',
								hidden: !isActive,
								onClick: () => {
									window.location.href = `/dashboard/invitaciones/${invitation.id}`;
								},
							},
							{
								label: 'Registrar venta',
								hidden: !isActive || invitation.kind !== 'client',
								onClick: () => {
									window.location.href = invitationOrderHref(invitation.id);
								},
							},
							...accessActions.map((action) => ({
								label: INVITATION_ACCESS_ACTION_COPY[action].menuLabel,
								destructive: INVITATION_ACCESS_ACTION_COPY[action].destructive,
								onClick: () => onAccessAction(invitation, action),
							})),
							{
								label: 'Archivar',
								hidden: !isActive,
								onClick: () => onArchive(invitation),
							},
							{
								label: 'Restaurar',
								hidden: isActive,
								onClick: () => onRestore(invitation),
							},
							{
								label: 'Eliminar permanentemente',
								hidden: isActive,
								destructive: true,
								onClick: () => onPermanentDelete(invitation),
							},
						]}
					/>
				</div>
			</td>
		</tr>
	);
};

const EMPTY_STATE_MESSAGES: Record<FilterTab, string> = {
	work_in_progress: 'No hay invitaciones en proceso.',
	upcoming: 'No hay invitaciones vigentes.',
	past: 'No hay invitaciones pasadas.',
	unknown: 'No hay fechas pendientes de verificar.',
	all: 'No hay invitaciones activas. Las invitaciones de cliente se crean con el flujo administrado (pnpm invitation:release).',
	drafts: 'No hay borradores.',
	published: 'No hay invitaciones publicadas.',
	archived: 'No hay invitaciones archivadas.',
	needs_attention: 'No hay invitaciones que requieran atención.',
	unpaid: 'No hay invitaciones con pago pendiente.',
	disabled: 'No hay invitaciones deshabilitadas.',
};

const InvitationList: FC = () => {
	const {
		items: loadedItems,
		canReviewManually,
		reloadInvitations,
		loading,
		error,
		archiveInvitation,
		restoreInvitation,
		permanentlyDeleteInvitation,
	} = useInvitationAdmin({ autoLoad: true });
	const [now, setNow] = useState(() => new Date());
	useEffect(() => {
		const refresh = () => setNow(new Date());
		const timer = window.setInterval(refresh, 30_000);
		window.addEventListener('focus', refresh);
		document.addEventListener('visibilitychange', refresh);
		return () => {
			window.clearInterval(timer);
			window.removeEventListener('focus', refresh);
			document.removeEventListener('visibilitychange', refresh);
		};
	}, []);
	const items = useMemo(
		() =>
			loadedItems.map((item) => ({
				...item,
				validity: classifyInvitationDate(
					item.kind,
					item.eventDate,
					item.eventTimeZone,
					now,
				),
			})),
		[loadedItems, now],
	);
	const [actionError, setActionError] = useState('');
	const [activeTab, setActiveTab] = useState<FilterTab>('upcoming');

	const [searchQuery, setSearchQuery] = useState('');
	const [debouncedSearch, setDebouncedSearch] = useState('');

	useEffect(() => {
		const timer = setTimeout(() => {
			setDebouncedSearch(searchQuery);
		}, 300);
		return () => clearTimeout(timer);
	}, [searchQuery]);

	const [confirmState, setConfirmState] = useState<{
		type: 'archive' | 'restore' | 'delete';
		invitation: InvitationDTO;
	} | null>(null);
	const [accessConfirm, setAccessConfirm] = useState<{
		action: InvitationAccessAction;
		invitation: InvitationDTO;
	} | null>(null);
	const [accessSaving, setAccessSaving] = useState(false);

	const tabFiltered = useMemo(() => {
		const tab = FILTER_TABS.find((item) => item.key === activeTab);
		const selected = tab ? items.filter(tab.match) : [...items];
		if (activeTab === 'upcoming') {
			selected.sort(
				(a, b) =>
					(a.eventDate ?? '').localeCompare(b.eventDate ?? '') ||
					a.id.localeCompare(b.id),
			);
		}
		return selected;
	}, [items, activeTab]);

	const filteredItems = useMemo(() => {
		if (!debouncedSearch) return tabFiltered;
		const q = debouncedSearch.toLowerCase();
		return tabFiltered.filter(
			(invitation) =>
				invitation.title.toLowerCase().includes(q) ||
				(invitation.clientName && invitation.clientName.toLowerCase().includes(q)),
		);
	}, [tabFiltered, debouncedSearch]);

	const metrics = useMemo(() => {
		const active = items.filter((i) => !i.archivedAt);
		return {
			total: active.filter((i) => i.validity === 'upcoming').length,
			published: active.filter((i) => i.status === 'published').length,
			drafts: active.filter((i) => i.status === 'draft').length,
			archived: items.filter((i) => i.archivedAt).length,
		};
	}, [items]);

	const runAction = async (action: () => Promise<unknown>, fallback: string) => {
		setActionError('');
		try {
			await action();
		} catch (err) {
			setActionError(toErrorMessage(err, fallback));
		}
	};

	const handleArchive = (invitation: InvitationDTO) => {
		setConfirmState({ type: 'archive', invitation });
	};

	const handleRestore = (invitation: InvitationDTO) => {
		setConfirmState({ type: 'restore', invitation });
	};

	const handlePermanentDelete = (invitation: InvitationDTO) => {
		setConfirmState({ type: 'delete', invitation });
	};

	const handleAccessAction = (invitation: InvitationDTO, action: InvitationAccessAction) => {
		setAccessConfirm({ invitation, action });
	};

	const executeAccessConfirm = async () => {
		const access = accessConfirm?.invitation.access;
		if (!accessConfirm || !access) return;
		const { invitation, action } = accessConfirm;
		const expectedVersion = access.version;
		setAccessSaving(true);
		await runAction(async () => {
			await adminApi.setInvitationAccess(
				invitation.id,
				buildAccessCommand(action, expectedVersion),
			);
			await reloadInvitations();
		}, 'No se pudo cambiar el estado de pago o la visibilidad.');
		setAccessSaving(false);
		setAccessConfirm(null);
	};

	const executeConfirm = async () => {
		if (!confirmState) return;
		const { type, invitation } = confirmState;

		if (type === 'archive') {
			await runAction(
				() => archiveInvitation(invitation.id),
				'No se pudo archivar la invitación.',
			);
		} else if (type === 'restore') {
			await runAction(
				() => restoreInvitation(invitation.id),
				'No se pudo restaurar la invitación.',
			);
		} else if (type === 'delete') {
			await runAction(
				() => permanentlyDeleteInvitation(invitation.id),
				'No se pudo eliminar definitivamente la invitación.',
			);
		}
		setConfirmState(null);
	};

	return (
		<div className="intake-list">
			<header className="intake-list__header">
				<div>
					<h2 className="intake-list__title">Producción de invitaciones</h2>
					<p className="intake-list__subtitle">
						Administre las invitaciones de cliente. Las nuevas invitaciones se crean con
						el flujo administrado.
					</p>
				</div>
			</header>

			{error && <p className="intake-list__error">{error}</p>}
			{actionError && <p className="intake-list__error">{actionError}</p>}

			<div
				className={`intake-list__metrics${loading ? ' intake-list__metrics--loading' : ''}`}
			>
				<span className="intake-list__metric">
					<span className="intake-list__metric-value">{metrics.total}</span>
					<span className="intake-list__metric-label">Invitaciones vigentes</span>
				</span>
				<span className="intake-list__metric">
					<span className="intake-list__metric-value">{metrics.published}</span>
					<span className="intake-list__metric-label">Publicadas</span>
				</span>
				<span className="intake-list__metric">
					<span className="intake-list__metric-value">{metrics.drafts}</span>
					<span className="intake-list__metric-label">Borradores</span>
				</span>
				<span className="intake-list__metric">
					<span className="intake-list__metric-value">{metrics.archived}</span>
					<span className="intake-list__metric-label">Archivadas</span>
				</span>
			</div>

			<div className="intake-list__toolbar">
				<div className="intake-list__search">
					<input
						type="text"
						className="intake-list__search-input"
						placeholder="Buscar por título o cliente..."
						value={searchQuery}
						onChange={(e) => setSearchQuery(e.target.value)}
						aria-label="Buscar invitaciones"
					/>
					{searchQuery && (
						<button
							type="button"
							className="intake-list__search-clear"
							onClick={() => setSearchQuery('')}
							aria-label="Limpiar búsqueda"
						>
							×
						</button>
					)}
				</div>
			</div>

			<nav className="intake-list__tabs">
				{FILTER_TABS.map((tab) => {
					const count = items.filter(tab.match).length;
					return (
						<button
							key={tab.key}
							aria-pressed={activeTab === tab.key}
							type="button"
							className={`intake-list__tab${activeTab === tab.key ? ' intake-list__tab--active' : ''}${!tab.isPrimary ? ' intake-list__tab--secondary' : ''}`}
							onClick={() => setActiveTab(tab.key)}
						>
							{tab.label}
							{count > 0 && <span className="intake-list__tab-count">{count}</span>}
						</button>
					);
				})}
			</nav>

			{loading ? (
				<div className="intake-list__loading">
					{[...Array(4)].map((_, i) => (
						<div key={i} className="intake-list__skeleton-row" />
					))}
				</div>
			) : filteredItems.length === 0 ? (
				<EmptyState message={EMPTY_STATE_MESSAGES[activeTab]} />
			) : (
				<div className="intake-list__table-wrap">
					<table className="intake-list__table">
						<thead>
							<tr>
								<th>Invitación</th>
								<th>Cliente</th>
								<th>Estado</th>
								<th>Actualizado</th>
								<th>Acciones</th>
							</tr>
						</thead>
						<tbody>
							{filteredItems.map((invitation) => (
								<InvitationTableRow
									onUpdated={reloadInvitations}
									canReviewManually={canReviewManually}
									key={invitation.id}
									invitation={invitation}
									onArchive={handleArchive}
									onRestore={handleRestore}
									onPermanentDelete={handlePermanentDelete}
									onAccessAction={handleAccessAction}
								/>
							))}
						</tbody>
					</table>
				</div>
			)}

			{accessConfirm && (
				<ConfirmModal
					title={`${INVITATION_ACCESS_ACTION_COPY[accessConfirm.action].title}: ${accessConfirm.invitation.title}`}
					message={INVITATION_ACCESS_ACTION_COPY[accessConfirm.action].message}
					confirmLabel={INVITATION_ACCESS_ACTION_COPY[accessConfirm.action].confirmLabel}
					destructive={INVITATION_ACCESS_ACTION_COPY[accessConfirm.action].destructive}
					loading={accessSaving}
					onConfirm={() => void executeAccessConfirm()}
					onCancel={() => setAccessConfirm(null)}
				/>
			)}

			{confirmState &&
				(() => {
					const CONFIRM_CONFIGS = {
						archive: {
							title: 'Archivar invitación',
							message:
								'La invitación dejará de aparecer en la lista activa. Puede restaurarla después.',
							confirmLabel: 'Archivar',
						},
						restore: {
							title: 'Restaurar invitación',
							message: 'La invitación volverá a aparecer en la lista activa.',
							confirmLabel: 'Restaurar',
						},
						delete: {
							title: 'Eliminar permanentemente',
							message:
								'Esta acción no se puede deshacer. Se eliminarán todos los datos asociados a esta invitación.',
							confirmLabel: 'Eliminar definitivamente',
							destructive: true,
						},
					} as const;
					const config = CONFIRM_CONFIGS[confirmState.type];
					return (
						<ConfirmModal
							title={config.title}
							message={config.message}
							confirmLabel={config.confirmLabel}
							destructive={'destructive' in config ? true : undefined}
							onConfirm={executeConfirm}
							onCancel={() => setConfirmState(null)}
						/>
					);
				})()}
		</div>
	);
};

export default InvitationList;
