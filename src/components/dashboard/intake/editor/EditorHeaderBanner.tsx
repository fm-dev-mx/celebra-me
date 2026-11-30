import EditorDivergenceBanner from '@/components/intake/EditorDivergenceBanner';
import type {
	InvitationEditorContextDTO,
	InvitationEditorMetadata,
} from '@/lib/dashboard/dto/intake';
import { INVITATION_STATUS_LABELS } from '@/lib/intake/labels';
import { buildPublicInvitationPath } from '@/utils/invitation-link';

const CONTENT_SOURCE_LABELS: Record<string, string> = {
	draft: 'Con borrador local',
	published: 'Basado en versión pública',
	empty: 'Sin contenido',
	mixed: 'Contenido combinado',
};

interface Props {
	context: InvitationEditorContextDTO;
	metadata: InvitationEditorMetadata;
	noDraftWarning: string | null;
	publishWarning: string | null;
	publishWarningSections: Array<{ id: string; label: string }>;
	showPublishSuccess: boolean;
	publishedSlug: string | null;
	onContinueEditing: () => void;
}

export default function EditorHeaderBanner({
	context,
	metadata,
	noDraftWarning,
	publishWarning,
	publishWarningSections,
	showPublishSuccess,
	publishedSlug,
	onContinueEditing,
}: Props) {
	return (
		<header className="invitation-editor__header">
			<div className="invitation-editor__header-info">
				<div className="invitation-editor__header-badges">
					<span
						className={`invitation-editor__content-badge invitation-editor__content-badge--${context.contentSource}`}
					>
						{CONTENT_SOURCE_LABELS[context.contentSource] ?? context.contentSource}
					</span>
				</div>
				<h1>{metadata.title}</h1>
				<div className="invitation-editor__header-meta">
					<span
						className={`invitation-editor__status-badge invitation-editor__status-badge--${metadata.status}`}
					>
						{INVITATION_STATUS_LABELS[metadata.status] ?? metadata.status}
					</span>
					{context.publication.version != null && (
						<span className="invitation-editor__version-badge">
							v{context.publication.version}
						</span>
					)}
					<span className="invitation-editor__publication-state">
						{context.publication.hasUnpublishedChanges
							? 'Hay cambios sin publicar'
							: 'La versión pública está actualizada'}
					</span>
				</div>
				<EditorDivergenceBanner
					divergenceState={context.divergence?.state}
					targetEnvironment={context.divergence?.targetEnvironment}
					affectedFieldCount={context.divergence?.affectedFieldCount}
					affectedSectionCount={context.divergence?.affectedSectionCount}
					affectedSections={context.divergence?.affectedSections}
					isReleaseBlocked={context.divergence?.isReleaseBlocked}
				/>
			</div>
			{noDraftWarning && (
				<p className="invitation-editor__warning invitation-editor__warning--guard">
					{noDraftWarning}
				</p>
			)}
			{publishWarning && (
				<div className="invitation-editor__warning invitation-editor__warning--guard">
					<p>{publishWarning}</p>
					{publishWarningSections.length > 0 && (
						<div>
							{publishWarningSections.map((section) => (
								<a href={`#${section.id}`} key={section.id}>
									{section.label}
								</a>
							))}
						</div>
					)}
				</div>
			)}
			{!context.publication.hasPublishedContent && (
				<div className="invitation-editor__warning invitation-editor__warning--guard">
					<p>
						<strong>Sin publicación.</strong> La URL pública{' '}
						<code>
							/{context.invitation.eventType}/{context.invitation.slug ?? '...'}
						</code>{' '}
						no está disponible hasta que publique. Use <strong>Vista previa</strong>{' '}
						para ver el borrador.
					</p>
				</div>
			)}
			{showPublishSuccess && publishedSlug && (
				<div className="invitation-editor__publish-success">
					<h2>¡Publicado exitosamente!</h2>
					<p>Los cambios ya están visibles en la página pública.</p>
					<div className="invitation-editor__publish-actions">
						<a
							href={buildPublicInvitationPath(
								context.invitation.eventType,
								publishedSlug,
							)}
							target="_blank"
							rel="noopener noreferrer"
							className="invitation-editor__primary-action"
						>
							Ver página pública
						</a>
						<a
							href="/dashboard/invitaciones"
							className="invitation-editor__secondary-action"
						>
							Volver al listado
						</a>
						<button
							type="button"
							className="invitation-editor__secondary-action"
							onClick={onContinueEditing}
						>
							Seguir editando
						</button>
					</div>
				</div>
			)}
		</header>
	);
}
