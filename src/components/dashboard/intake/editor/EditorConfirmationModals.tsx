import ConfirmModal from '@/components/dashboard/intake/ConfirmModal';
import type { InvitationPublicationPreflightDTO } from '@/lib/dashboard/dto/intake';
import type { PublicationFeedback } from '@/lib/intake/publication-feedback';
import type { InvitationEditorSectionKey } from '@/lib/intake/schemas/invitation-editor.schema';

export type EditorConfirmationState =
	| 'publish'
	| 'restore'
	| 'assign-owner'
	| 'discard'
	| { type: 'restore-section'; section: InvitationEditorSectionKey; label: string }
	| null;

interface Props {
	confirmation: EditorConfirmationState;
	operationType: string;
	previewUrl: string;
	publicationPreflight: InvitationPublicationPreflightDTO | null;
	publicationFeedback: PublicationFeedback;
	onCancel: () => void;
	onAssignOwner: () => void;
	onDiscardChanges: () => void;
	onRestorePublished: () => void;
	onRestoreSection: (section: InvitationEditorSectionKey) => void;
	onClosePublication: () => void;
	onConfirmPublication: () => void;
}

export default function EditorConfirmationModals({
	confirmation,
	operationType,
	previewUrl,
	publicationPreflight,
	publicationFeedback,
	onCancel,
	onAssignOwner,
	onDiscardChanges,
	onRestorePublished,
	onRestoreSection,
	onClosePublication,
	onConfirmPublication,
}: Props) {
	if (confirmation === 'assign-owner') {
		return (
			<ConfirmModal
				title="¿Asignarse como propietario de esta invitación?"
				message="La invitación quedará asignada a su cuenta. Se requiere un propietario para publicar."
				confirmLabel="Asignarme"
				loading={operationType === 'assigning-owner'}
				onCancel={onCancel}
				onConfirm={onAssignOwner}
			/>
		);
	}

	if (confirmation === 'discard') {
		return (
			<ConfirmModal
				title="¿Descartar todos los cambios sin guardar?"
				message="Se perderán los cambios que no ha guardado. El borrador guardado y la versión pública no se modifican."
				confirmLabel="Descartar cambios"
				destructive
				onCancel={onCancel}
				onConfirm={onDiscardChanges}
			/>
		);
	}

	if (confirmation === 'restore') {
		return (
			<ConfirmModal
				title="Restaurar todo el borrador"
				message="Esta acción descartará todos los cambios no publicados del borrador y lo reemplazará con la versión pública actual convertida al contrato editable. El contenido publicado no se modifica."
				confirmLabel="Descartar todos los cambios del borrador"
				destructive
				loading={operationType === 'restoring'}
				onCancel={onCancel}
				onConfirm={onRestorePublished}
			/>
		);
	}

	if (
		confirmation &&
		typeof confirmation === 'object' &&
		confirmation.type === 'restore-section'
	) {
		return (
			<ConfirmModal
				title={`Restaurar «${confirmation.label}»`}
				message={`Solo se descartarán los cambios no publicados de «${confirmation.label}». El resto del borrador se conserva. El contenido publicado no se modifica.`}
				confirmLabel="Restaurar versión publicada"
				destructive
				loading={operationType === 'restoring'}
				onCancel={onCancel}
				onConfirm={() => onRestoreSection(confirmation.section)}
			/>
		);
	}

	if (confirmation === 'publish') {
		return (
			<ConfirmModal
				title="Publicar cambios"
				message={
					operationType === 'preflighting'
						? 'Estamos revisando los cambios guardados antes de publicar.'
						: operationType === 'publishing'
							? 'Estamos publicando la revisión confirmada. No cierre esta ventana.'
							: 'El borrador guardado reemplazará la versión pública actual. Revise la vista previa antes de continuar.'
				}
				confirmLabel={
					publicationFeedback.state === 'success' ||
					(publicationFeedback.state === 'error' && !publicationFeedback.retryable)
						? 'Cerrar'
						: 'Publicar cambios'
				}
				previewUrl={previewUrl}
				summary={
					publicationPreflight?.changedSections.map((section) => section.sectionLabel) ??
					[]
				}
				feedback={publicationFeedback.state === 'idle' ? undefined : publicationFeedback}
				hideCancel={publicationFeedback.state === 'success'}
				loading={operationType === 'publishing' || operationType === 'preflighting'}
				onCancel={onClosePublication}
				onConfirm={onConfirmPublication}
			/>
		);
	}

	return null;
}
