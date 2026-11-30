import Field from '@/components/dashboard/intake/editor/Field';
import SectionCard, {
	type SectionRestoreProps,
} from '@/components/dashboard/intake/editor/SectionCard';
import TextArea from '@/components/dashboard/intake/editor/TextArea';
import { formatDateLong } from '@/lib/intake/constants';
import type { DraftContent } from '@/lib/intake/schemas/invitation-content-draft.schema';

type CountdownValue = NonNullable<DraftContent['countdown']>;

interface Props extends SectionRestoreProps {
	value: CountdownValue;
	localDateTime?: string;
	heroDate?: string;
	onChange: (patch: Partial<CountdownValue>) => void;
	dirty: boolean;
	error?: string;
	success?: string;
	sourceBadge?: { source: string; label: string };
	visible?: boolean;
}

export default function CountdownSectionEditor({
	value,
	localDateTime,
	heroDate,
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
			id="countdown"
			title="Cuenta regresiva"
			description="Esta sección pública usa la fecha principal de la invitación."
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
					label="Título"
					placeholder="La gala comienza en"
					value={value.title ?? ''}
					onChange={(title) => onChange({ title })}
				/>
				<div className="invitation-editor__field">
					<span>Fecha visible en cuenta regresiva</span>
					<div className="invitation-editor__countdown-preview">
						<span className="invitation-editor__countdown-preview-date">
							{localDateTime
								? localDateTime.replace('T', ' ')
								: heroDate
									? formatDateLong(heroDate)
									: 'Sin fecha'}
						</span>
					</div>
				</div>
			</div>
			<TextArea
				label="Texto inferior"
				placeholder="Viñedos · Los Mochis, Sinaloa"
				value={value.footerText ?? ''}
				onChange={(footerText) => onChange({ footerText })}
			/>
			<p className="invitation-editor__helper-text">
				El texto inferior aparece debajo de la fecha. Use este campo para mostrar lugar,
				ciudad o una frase corta. La fecha se toma automáticamente de la Portada.
			</p>
		</SectionCard>
	);
}
