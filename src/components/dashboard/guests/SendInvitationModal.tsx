import React, { useState } from 'react';
import ModalShell from '@/components/dashboard/ModalShell';
import PhoneInputGroup from '@/components/shared/PhoneInputGroup';
import { WhatsAppIcon } from '@/components/common/icons/social/WhatsApp';
import { CopyIcon } from '@/components/common/icons/ui';
import GuestPeopleStepper from '@/components/dashboard/guests/GuestPeopleStepper';
import { RSVP_GUEST_CAP_TECHNICAL_MAX as MAX_CUSTOM_ATTENDEES } from '@/lib/rsvp/guest-cap';
import {
	useSendInvitation,
	type UseSendInvitationOptions,
} from '@/components/dashboard/guests/use-send-invitation';
import {
	SendGuestSummary,
	SendMessagePreview,
} from '@/components/dashboard/guests/SendInvitationParts';
import type { ShareFlowMode } from '@/components/dashboard/guests/guest-presenter';

/** The send flow's options; the modal only swaps the hook's `onDone` for `onClose`. */
type SendInvitationModalProps = Omit<UseSendInvitationOptions, 'onDone'> & {
	onClose: () => void;
};

const MODE_TITLES: Record<ShareFlowMode, string> = {
	'pending-invitation': 'Enviar invitación',
	'single-invitation': 'Compartir invitación',
	'pending-reminder': 'Enviar recordatorio',
	'single-reminder': 'Enviar recordatorio',
	'pending-memories': 'Pedir fotos y videos',
};

const SendInvitationModal: React.FC<SendInvitationModalProps> = ({ onClose, ...options }) => {
	const { guest, templates, mode = 'pending-invitation' } = options;
	const {
		editName,
		setEditName,
		setEditMaxAttendees,
		editPhone,
		setEditPhone,
		editCountryCode,
		setEditCountryCode,
		phoneError,
		shareStatus,
		fallbackGuest,
		markError,
		advancing,
		pendingCount,
		canSendToPhone,
		editingMessage,
		activeMessage,
		localMessageOverride,
		messageError,
		isQueueMode,
		isReminderMode,
		copySuccess,
		handleEditMessage,
		handleCancelEditMessage,
		handleResetMessage,
		handleUpdateLocalMessage,
		handleCopyMessageAction,
		handleSaveAndShare,
		handleCopyOnly,
		handleCopyAndMarkSent,
		handleKeepPending,
		handlePostpone,
	} = useSendInvitation({ ...options, onDone: onClose });

	// Raw text so the host can clear the field while typing a larger number.
	const [peopleInput, setPeopleInput] = useState(() =>
		guest ? String(guest.maxAllowedAttendees) : '1',
	);
	const [customAttendeesError, setCustomAttendeesError] = useState<string | null>(null);
	// Guest details stay summarized so review-and-send fits one screen; edits open on demand.
	const [detailsOpen, setDetailsOpen] = useState(false);

	React.useEffect(() => {
		if (!guest) return;
		setPeopleInput(String(guest.maxAllowedAttendees));
		setCustomAttendeesError(null);
		setDetailsOpen(false);
	}, [guest]);

	const handlePeopleChange = (value: string) => {
		setPeopleInput(value);
		const parsed = parseInt(value, 10);
		if (!isNaN(parsed) && parsed >= 1 && parsed <= MAX_CUSTOM_ATTENDEES) {
			setEditMaxAttendees(parsed);
			setCustomAttendeesError(null);
		}
	};

	if (!guest) {
		return (
			<ModalShell
				title={MODE_TITLES[mode]}
				onClose={onClose}
				footer={
					<button type="button" className="btn-primary" onClick={onClose}>
						Cerrar
					</button>
				}
			>
				<div className="dashboard-modal__content">
					<p className="dashboard-modal__confirm-text">
						{mode === 'pending-memories'
							? 'Ya no hay invitados pendientes por pedirles fotos.'
							: mode === 'pending-reminder'
								? 'No hay recordatorios pendientes por enviar.'
								: 'No hay invitaciones pendientes por enviar.'}
					</p>
				</div>
			</ModalShell>
		);
	}

	const subtitle = isQueueMode ? (
		<span className="dashboard-modal__queue-count">
			{pendingCount}{' '}
			{mode === 'pending-memories'
				? 'por pedir fotos'
				: isReminderMode
					? 'recordatorios pendientes'
					: pendingCount === 1
						? 'pendiente'
						: 'pendientes'}
		</span>
	) : undefined;

	const phoneValid = editPhone.trim().length > 0 && canSendToPhone;
	const renderFormSection = (hasDetailsError: boolean) => (
		<div id="send-invitation-details" className="send-invitation__form-section">
			<div className="dashboard-form-field send-invitation__field">
				<label htmlFor="send-name">Nombre del invitado</label>
				<input
					id="send-name"
					autoFocus
					value={editName}
					onChange={(e) => setEditName(e.target.value)}
					placeholder="Nombre completo"
					className="send-invitation__input"
				/>
			</div>

			<div className="dashboard-form-field send-invitation__field send-invitation__companion-section">
				<label htmlFor="send-people">¿Cuántas personas vienen?</label>
				<span id="send-people-hint" className="guest-field-hint">
					Incluya al invitado principal.
				</span>
				<GuestPeopleStepper
					id="send-people"
					value={peopleInput}
					max={MAX_CUSTOM_ATTENDEES}
					onChange={handlePeopleChange}
					describedBy="send-people-hint"
					invalid={Boolean(customAttendeesError)}
				/>
				{customAttendeesError && (
					<span className="guest-field-error">{customAttendeesError}</span>
				)}
			</div>

			<PhoneInputGroup
				id="send"
				countryCode={editCountryCode}
				phone={editPhone}
				onCountryCodeChange={setEditCountryCode}
				onPhoneChange={(val) => {
					setEditPhone(val);
				}}
				error={phoneError}
				label="Teléfono / WhatsApp"
				showOptional
			/>
			{!hasDetailsError && (
				<button
					type="button"
					className="send-invitation__summary-edit send-invitation__details-done"
					aria-expanded={true}
					aria-controls="send-invitation-details"
					onClick={() => setDetailsOpen(false)}
				>
					Listo
				</button>
			)}
		</div>
	);

	// Errors keep the fields open; otherwise they open only when the host asks.
	const renderGuestDetails = () => {
		const hasDetailsError = Boolean(customAttendeesError || phoneError) || !editName.trim();
		return (
			<>
				{detailsOpen || hasDetailsError ? (
					renderFormSection(hasDetailsError)
				) : (
					<SendGuestSummary
						name={editName}
						peopleInput={peopleInput}
						phone={editPhone}
						countryCode={editCountryCode}
						onEdit={() => setDetailsOpen(true)}
					/>
				)}
				{!editPhone.trim() && !phoneError && (
					<p className="send-invitation__hint">
						Sin teléfono: WhatsApp le pedirá elegir el contacto.
					</p>
				)}
			</>
		);
	};

	const renderMessageSection = () => (
		<div className="send-invitation__message-section">
			<div className="send-invitation__message-header">
				<span className="send-invitation__message-label">Mensaje</span>
				<span
					className={[
						'send-invitation__mode-label',
						editingMessage && 'send-invitation__mode-label--editing',
					]
						.filter(Boolean)
						.join(' ')}
				>
					{editingMessage ? 'Editando' : 'Vista previa'}
				</span>
			</div>

			{editingMessage ? (
				<>
					<div className="send-invitation__preview-card">
						<textarea
							className="send-invitation__textarea"
							rows={4}
							maxLength={500}
							autoFocus
							value={localMessageOverride}
							onChange={(e) => handleUpdateLocalMessage(e.target.value)}
						/>
					</div>
					{messageError && <p className="send-invitation__field-error">{messageError}</p>}
					<div className="send-invitation__edit-actions">
						<button
							type="button"
							className="btn-secondary btn-secondary--modal"
							onClick={handleCancelEditMessage}
						>
							Cancelar edición
						</button>
						<button
							type="button"
							className="btn-secondary btn-secondary--modal"
							onClick={handleResetMessage}
						>
							Restablecer desde plantilla
						</button>
					</div>
				</>
			) : (
				<>
					<SendMessagePreview message={activeMessage} onEdit={handleEditMessage} />
				</>
			)}

			{copySuccess && (
				<span className="send-invitation__copy-feedback" role="status">
					Mensaje copiado
				</span>
			)}
		</div>
	);

	const renderFallbackSection = () =>
		fallbackGuest && (
			<div className="dashboard-modal__fallback">
				<p className="dashboard-modal__description">
					No se pudo abrir el método de envío. Puede copiar la
					{isReminderMode ? ' mensaje de recordatorio' : ' invitación'}.
				</p>
				<div className="send-share-guest">
					<span className="send-share-guest__name">{fallbackGuest.fullName}</span>
					{fallbackGuest.phone && (
						<span className="send-share-guest__phone">{fallbackGuest.phone}</span>
					)}
				</div>
				<div className="dashboard-modal__fallback-actions">
					<button type="button" className="btn-primary" onClick={handleCopyOnly}>
						<CopyIcon className="share-icon" size={16} />
						{isReminderMode ? 'Copiar recordatorio' : 'Copiar invitación'}
					</button>
					{!isReminderMode && (
						<button
							type="button"
							className="btn-primary"
							onClick={handleCopyAndMarkSent}
							disabled={advancing}
						>
							Copiar y marcar como enviada
						</button>
					)}
					<button
						type="button"
						className="btn-secondary btn-secondary--modal"
						onClick={handleKeepPending}
					>
						{isReminderMode ? 'Cerrar' : 'Mantener pendiente'}
					</button>
				</div>
				{markError && <span className="guest-field-error">{markError}</span>}
			</div>
		);

	const handleSaveWithCustomValidation = React.useCallback(() => {
		const parsed = parseInt(peopleInput.trim(), 10);
		if (isNaN(parsed) || parsed < 1) {
			setCustomAttendeesError('Indique cuántas personas vienen.');
			return;
		}
		if (parsed > MAX_CUSTOM_ATTENDEES) {
			setCustomAttendeesError('El valor excede el límite técnico permitido.');
			return;
		}
		setCustomAttendeesError(null);
		handleSaveAndShare();
	}, [peopleInput, handleSaveAndShare]);

	const ctaLabel = isReminderMode
		? 'Enviar recordatorio'
		: phoneValid
			? 'Compartir por WhatsApp'
			: 'Compartir invitación';

	const renderIdleFooter = () => (
		<>
			<button
				type="button"
				className="btn-secondary btn-secondary--modal dashboard-modal__footer-cancel"
				onClick={onClose}
			>
				Cancelar
			</button>
			<button
				type="button"
				className="btn-primary"
				onClick={handleSaveWithCustomValidation}
				disabled={shareStatus !== 'idle'}
			>
				{phoneValid ? <WhatsAppIcon className="share-icon" size={16} /> : null}
				{ctaLabel}
			</button>
			<span className="send-invitation__footer-secondary">
				<button
					type="button"
					className="send-invitation__footer-text-link"
					onClick={handleCopyMessageAction}
					disabled={shareStatus !== 'idle'}
				>
					<CopyIcon size={14} />
					Copiar mensaje
				</button>
				{isQueueMode && pendingCount > 1 && (
					<button
						type="button"
						className="send-invitation__footer-text-link"
						onClick={handlePostpone}
						disabled={shareStatus !== 'idle'}
					>
						Enviar después
					</button>
				)}
			</span>
		</>
	);

	return (
		<ModalShell
			title={MODE_TITLES[mode]}
			subtitle={subtitle}
			className="dashboard-modal--send-invitation"
			onClose={onClose}
			footer={
				<>
					{shareStatus === 'idle' && renderIdleFooter()}
					{shareStatus === 'fallback' && (
						<button type="button" className="btn-primary" onClick={onClose}>
							Cerrar
						</button>
					)}
				</>
			}
		>
			<div className="dashboard-modal__content">
				{shareStatus === 'idle' && (
					<div
						className={`send-invitation${isReminderMode ? ' send-invitation--reminder' : ''}`}
					>
						{renderGuestDetails()}
						{templates && renderMessageSection()}
						<p className="send-invitation__hint">
							Al abrirse WhatsApp, espere a que aparezca la foto antes de enviar.
						</p>
					</div>
				)}
				{shareStatus === 'fallback' && renderFallbackSection()}
			</div>
		</ModalShell>
	);
};

export default SendInvitationModal;
