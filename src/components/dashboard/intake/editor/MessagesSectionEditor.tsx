import Field from '@/components/dashboard/intake/editor/Field';
import ImageAssetField from '@/components/dashboard/intake/editor/ImageAssetField';
import OverlaySafeAreaFields from '@/components/dashboard/intake/editor/OverlaySafeAreaFields';
import SectionCard, {
	type SectionRestoreProps,
} from '@/components/dashboard/intake/editor/SectionCard';
import TextArea from '@/components/dashboard/intake/editor/TextArea';
import TextPresetPicker from '@/components/dashboard/intake/editor/TextPresetPicker';
import type { DraftContent } from '@/lib/intake/schemas/invitation-content-draft.schema';
import type { AssetItem } from '@/lib/intake/use-asset-library';

type QuoteValue = NonNullable<DraftContent['quote']>;
type ThankYouValue = NonNullable<DraftContent['thankYou']>;

interface Props {
	quote: QuoteValue;
	thankYou: ThankYouValue;
	eventType: string;
	invitationId?: string;
	assetLookupSlug?: string;
	assets: AssetItem[];
	dirty: boolean;
	error?: string;
	success?: string;
	quoteSourceBadge?: { source: string; label: string };
	thankYouSourceBadge?: { source: string; label: string };
	activeEditorCardId: string;
	restoreProps: SectionRestoreProps;
	onUpdateQuote: (next: QuoteValue) => void;
	onUpdateThankYou: (next: ThankYouValue) => void;
	onOpenThankYouImagePicker: () => void;
}

export default function MessagesSectionEditor({
	quote,
	thankYou,
	eventType,
	invitationId,
	assetLookupSlug,
	assets,
	dirty,
	error,
	success,
	quoteSourceBadge,
	thankYouSourceBadge,
	activeEditorCardId,
	restoreProps,
	onUpdateQuote,
	onUpdateThankYou,
	onOpenThankYouImagePicker,
}: Props) {
	return (
		<>
			<SectionCard
				id="quote"
				title="Frase"
				description="Texto destacado que acompaña la apertura de la invitación."
				dirty={dirty}
				error={error}
				success={success}
				sourceBadge={quoteSourceBadge}
				visible={activeEditorCardId === 'quote'}
				{...restoreProps}
			>
				<TextArea
					label="Frase"
					value={quote.text ?? ''}
					onChange={(text) => onUpdateQuote({ ...quote, text })}
					labelExtra={
						<TextPresetPicker
							section="quote"
							eventType={eventType}
							onSelect={(text) => onUpdateQuote({ ...quote, text })}
						/>
					}
				/>
				<Field
					label="Autor"
					value={quote.author ?? ''}
					onChange={(author) => onUpdateQuote({ ...quote, author })}
				/>
			</SectionCard>

			<SectionCard
				id="thankYou"
				title="Agradecimiento"
				description="Mensaje final visible al cierre de la invitación."
				dirty={dirty}
				error={error}
				success={success}
				sourceBadge={thankYouSourceBadge}
				visible={activeEditorCardId === 'thankYou'}
				{...restoreProps}
			>
				<TextArea
					label="Mensaje de agradecimiento"
					value={thankYou.message ?? ''}
					onChange={(message) => onUpdateThankYou({ ...thankYou, message })}
					labelExtra={
						<TextPresetPicker
							section="thankYou"
							onSelect={(message) => onUpdateThankYou({ ...thankYou, message })}
						/>
					}
				/>
				<Field
					label="Firma"
					value={thankYou.closingName ?? ''}
					onChange={(closingName) => onUpdateThankYou({ ...thankYou, closingName })}
				/>
				<div className="invitation-editor__field-grid">
					<Field
						label="Frase de cierre"
						value={thankYou.closingPhrase ?? ''}
						onChange={(closingPhrase) =>
							onUpdateThankYou({ ...thankYou, closingPhrase })
						}
					/>
					<Field
						label="Fecha visible"
						value={thankYou.date ?? ''}
						onChange={(date) => onUpdateThankYou({ ...thankYou, date })}
					/>
					<Field
						label="Punto focal"
						value={thankYou.focalPoint ?? ''}
						onChange={(value) =>
							onUpdateThankYou({ ...thankYou, focalPoint: value || undefined })
						}
					/>
					<label className="invitation-editor__field">
						<span>Ancla del texto</span>
						<select
							value={thankYou.overlayAnchor ?? ''}
							onChange={(event) =>
								onUpdateThankYou({
									...thankYou,
									overlayAnchor: (event.target.value || undefined) as
										'left' | 'right' | 'top' | 'bottom' | undefined,
								})
							}
						>
							<option value="">Automática</option>
							<option value="left">Izquierda</option>
							<option value="right">Derecha</option>
							<option value="top">Arriba</option>
							<option value="bottom">Abajo</option>
						</select>
					</label>
				</div>
				<OverlaySafeAreaFields
					value={thankYou.overlaySafeArea}
					onChange={(overlaySafeArea) =>
						onUpdateThankYou({ ...thankYou, overlaySafeArea })
					}
				/>
				{invitationId && (
					<ImageAssetField
						label="Imagen de agradecimiento"
						value={thankYou.image}
						assetLookupSlug={assetLookupSlug}
						assets={assets}
						onOpenLibrary={onOpenThankYouImagePicker}
					/>
				)}
			</SectionCard>
		</>
	);
}
