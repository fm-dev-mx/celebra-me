import Field from '@/components/dashboard/intake/editor/Field';
import SectionCard, {
	type SectionRestoreProps,
} from '@/components/dashboard/intake/editor/SectionCard';
import type { DraftContent } from '@/lib/intake/schemas/invitation-content-draft.schema';

type MusicValue = NonNullable<DraftContent['music']>;

interface Props extends SectionRestoreProps {
	value: MusicValue;
	onChange: (next: MusicValue) => void;
	dirty: boolean;
	error?: string;
	success?: string;
	sourceBadge?: { source: string; label: string };
	visible?: boolean;
}

export default function MusicSectionEditor({
	value,
	onChange,
	dirty,
	error,
	success,
	sourceBadge,
	visible,
	onRestorePublished,
	restoring,
}: Props) {
	return (
		<SectionCard
			id="music"
			title="Música"
			description="Pista musical de la experiencia pública."
			dirty={dirty}
			error={error}
			success={success}
			sourceBadge={sourceBadge}
			visible={visible}
			onRestorePublished={onRestorePublished}
			restoring={restoring}
		>
			<div className="invitation-editor__field-grid">
				<Field
					label="URL de audio"
					type="url"
					value={value.url ?? ''}
					onChange={(url) => onChange({ ...value, url })}
				/>
				<label className="invitation-editor__check">
					<input
						type="checkbox"
						checked={value.autoPlay ?? false}
						onChange={(event) => onChange({ ...value, autoPlay: event.target.checked })}
					/>
					<span>Reproducir música automáticamente</span>
				</label>
				<p className="invitation-editor__hint">
					Los navegadores pueden bloquear la reproducción automática. Si se bloquea, el
					invitado verá un control para iniciar la música manualmente.
				</p>
				<Field
					label="Título"
					value={value.title ?? ''}
					onChange={(title) => onChange({ ...value, title })}
				/>
			</div>
		</SectionCard>
	);
}
