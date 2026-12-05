import { useMemo, useState, type ChangeEvent } from 'react';
import type { MemoriesGuestQuota } from '@/lib/memories/contract/catalog';
import { MEMORIES_MAX_CAPTION_LENGTH } from '@/lib/memories/contract/limits';
import {
	isMemoriesVideoMime,
	resolveMemoriesFileMimeType,
	withMemoriesVideoFirstFrame,
} from '@/lib/memories/contract/media-policy';
import {
	buildMemoriesUploadLimitsCopy,
	memoriesCaptureCopy as copy,
	memoriesGalleryCopy as galleryCopy,
} from '@/lib/memories/copy';
import { memoriesIssueCopy } from '@/lib/memories/client/media-prep';
import type { MemoriesQueueEntry } from '@/lib/memories/client/upload-queue';
import { usePreviewUrls } from '@/components/memories/use-preview-urls';
import MemoriesChallenges, {
	MemoriesChallengeTagger,
	MemoriesPhotoTips,
} from '@/components/memories/MemoriesChallenges';
import type { MemoriesChallenge } from '@/lib/memories/challenges';

const NO_CHALLENGES: readonly MemoriesChallenge[] = [];
const NO_IDS: readonly string[] = [];

type UploadPanelProps = {
	inputId: string;
	accept: string;
	maxSessionVideos: number;
	/** Files picked and not yet queued (`ready` or `invalid`). */
	entries: readonly MemoriesQueueEntry[];
	quota: MemoriesGuestQuota | null;
	onFilesSelected: (files: File[]) => void;
	onRemove: (id: string) => void;
	onStart: (caption: string) => void;
	onCancel: () => void;
	/** The event's challenge list; empty hides the challenge card. */
	challenges?: readonly MemoriesChallenge[];
	challengeDoneIds?: readonly string[];
	/** False when this browser will not keep the progress after the page closes. */
	challengeProgressKept?: boolean;
	onToggleChallenge?: (id: string) => void;
	/** Pending challenges the guest says these picked files meet. */
	taggedChallengeIds?: readonly string[];
	onTagChallenges?: (ids: string[]) => void;
};

function isVideoFile(file: File): boolean {
	return isMemoriesVideoMime(resolveMemoriesFileMimeType(file) ?? file.type);
}

function QuotaMeter({
	quota,
	adding,
	addingVideos,
}: {
	quota: MemoriesGuestQuota;
	adding: number;
	addingVideos: number;
}) {
	const remainingAfter = Math.max(0, quota.files.remaining - adding);
	const videosAfter = Math.max(0, quota.videos.remaining - addingVideos);
	const used = quota.files.limit - remainingAfter;
	const percent = quota.files.limit > 0 ? Math.round((used / quota.files.limit) * 100) : 0;
	return (
		<div className="memories-guest-quota">
			<div className="memories-guest-quota__label">
				<span>{copy.quotaRemaining(remainingAfter, quota.files.limit)}</span>
				<span>{copy.quotaVideosRemaining(videosAfter)}</span>
			</div>
			<progress
				className="memories-guest-quota__bar"
				value={used}
				max={Math.max(quota.files.limit, 1)}
				aria-label={`${percent} % de su espacio usado`}
			/>
		</div>
	);
}

function FilePicker({
	inputId,
	accept,
	label,
	onFilesSelected,
	variant,
}: {
	inputId: string;
	accept: string;
	label: string;
	onFilesSelected: (files: File[]) => void;
	variant: 'zone' | 'tile';
}) {
	const onChange = (event: ChangeEvent<HTMLInputElement>) => {
		const files = Array.from(event.target.files ?? []);
		event.target.value = '';
		if (files.length > 0) onFilesSelected(files);
	};
	return (
		<>
			<input
				id={inputId}
				className="status-page__file-input"
				type="file"
				accept={accept}
				multiple
				aria-label={copy.chooseFile}
				onChange={onChange}
			/>
			<label
				htmlFor={inputId}
				className={
					variant === 'zone'
						? 'status-page__btn memories-guest-picker'
						: 'memories-guest-preview__add'
				}
			>
				<svg
					width={variant === 'zone' ? 34 : 22}
					height={variant === 'zone' ? 34 : 22}
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					strokeWidth="1.8"
					strokeLinejoin="round"
					aria-hidden="true"
				>
					{variant === 'zone' ? (
						<>
							<path d="M4 8h3l2-3h6l2 3h3v11H4z" />
							<circle cx="12" cy="13" r="3.5" />
						</>
					) : (
						<path d="M12 5v14M5 12h14" />
					)}
				</svg>
				{variant === 'zone' ? (
					<>
						<span className="memories-guest-picker__label">{label}</span>
						<span className="memories-guest-picker__hint">{copy.chooseFileHint}</span>
					</>
				) : (
					label
				)}
			</label>
		</>
	);
}

/** Step 1 picks one or more files; step 2 previews them before the upload starts. */
export default function MemoriesUploadPanel({
	inputId,
	accept,
	maxSessionVideos,
	entries,
	quota,
	onFilesSelected,
	onRemove,
	onStart,
	onCancel,
	challenges = NO_CHALLENGES,
	challengeDoneIds = NO_IDS,
	challengeProgressKept = true,
	onToggleChallenge = () => undefined,
	taggedChallengeIds = NO_IDS,
	onTagChallenges = () => undefined,
}: UploadPanelProps) {
	const [caption, setCaption] = useState('');
	const urls = usePreviewUrls(entries);
	const ready = useMemo(() => entries.filter((entry) => entry.status === 'ready'), [entries]);
	const readyVideos = ready.filter((entry) => isVideoFile(entry.file)).length;
	const invalidEntries = entries.filter((entry) => entry.status === 'invalid');

	if (entries.length === 0) {
		return (
			<section
				className="memories-guest-chooser"
				aria-labelledby={`${inputId}-chooser-title`}
			>
				<h2 id={`${inputId}-chooser-title`}>{copy.chooseFileTitle}</h2>
				<p>{copy.chooseFileBody}</p>
				<FilePicker
					inputId={inputId}
					accept={accept}
					label={copy.chooseFile}
					onFilesSelected={onFilesSelected}
					variant="zone"
				/>
				<MemoriesChallenges
					challenges={challenges}
					doneIds={challengeDoneIds}
					progressKept={challengeProgressKept}
					onToggle={onToggleChallenge}
				/>
				<MemoriesPhotoTips />
				{quota && quota.files.used > 0 ? (
					<QuotaMeter quota={quota} adding={0} addingVideos={0} />
				) : null}
				<details className="status-page__details">
					<summary>{copy.detailsLabel}</summary>
					<p>{buildMemoriesUploadLimitsCopy(maxSessionVideos)}</p>
					<p>{copy.privacyHint}</p>
				</details>
			</section>
		);
	}

	return (
		<section className="memories-guest-review" aria-labelledby={`${inputId}-review-title`}>
			<div>
				<h2 id={`${inputId}-review-title`}>{copy.reviewTitle(entries.length)}</h2>
				<p>{copy.reviewBody}</p>
			</div>
			<ul className="memories-guest-preview" aria-label="Archivos elegidos">
				{entries.map((entry) => {
					const url = urls[entry.id];
					const video = isVideoFile(entry.file);
					return (
						<li
							key={entry.id}
							className={`memories-guest-preview__item${entry.status === 'invalid' ? ' memories-guest-preview__item--invalid' : ''}`}
						>
							{url && entry.status !== 'invalid' ? (
								video ? (
									<video
										src={withMemoriesVideoFirstFrame(url)}
										muted
										playsInline
										preload="metadata"
										aria-hidden="true"
									/>
								) : (
									<img src={url} alt="" />
								)
							) : null}
							{video && entry.status !== 'invalid' ? (
								// WebKit may still paint no frame for a local file, so the
								// badge keeps a picked video recognizable before upload.
								<span className="memories-tile__badge" aria-hidden="true">
									<span className="memories-tile__play" />
									{galleryCopy.video}
								</span>
							) : null}
							<span className="memories-guest-preview__name">{entry.file.name}</span>
							{entry.status === 'invalid' && entry.issue ? (
								<span className="memories-guest-preview__issue">
									{copy.invalidTile[entry.issue] ?? copy.invalidTileFallback}
								</span>
							) : null}
							<button
								type="button"
								className="memories-guest-preview__remove"
								aria-label={copy.removeFile(entry.file.name)}
								onClick={() => onRemove(entry.id)}
							>
								<span aria-hidden="true">×</span>
							</button>
						</li>
					);
				})}
				<li>
					<FilePicker
						inputId={inputId}
						accept={accept}
						label={copy.addMore}
						onFilesSelected={onFilesSelected}
						variant="tile"
					/>
				</li>
			</ul>
			{invalidEntries.length > 0 ? (
				<div className="memories-notice memories-notice--danger" role="alert">
					<p>{copy.invalidSummary(invalidEntries.length)}</p>
					<ul className="memories-guest-review__issues">
						{invalidEntries.map((entry) => (
							<li key={entry.id}>
								<strong>{entry.file.name}:</strong>{' '}
								{entry.issue ? memoriesIssueCopy(entry.issue) : null}
							</li>
						))}
					</ul>
				</div>
			) : null}
			{/* Nothing to upload means nothing to tag. */}
			{ready.length > 0 ? (
				<MemoriesChallengeTagger
					challenges={challenges}
					doneIds={challengeDoneIds}
					taggedIds={taggedChallengeIds}
					onChange={onTagChallenges}
				/>
			) : null}
			<details className="status-page__details">
				<summary>{copy.captionToggle}</summary>
				<label htmlFor={`${inputId}-caption`}>{copy.captionLabelAll}</label>
				<textarea
					id={`${inputId}-caption`}
					value={caption}
					maxLength={MEMORIES_MAX_CAPTION_LENGTH}
					placeholder={copy.captionPlaceholder}
					onChange={(event) => setCaption(event.target.value)}
				/>
			</details>
			{quota ? (
				<QuotaMeter quota={quota} adding={ready.length} addingVideos={readyVideos} />
			) : null}
			<div className="memories-guest-review__bar">
				<button
					type="button"
					className="status-page__btn"
					disabled={ready.length === 0}
					onClick={() => onStart(caption)}
				>
					{copy.confirmUploadCount(ready.length)}
				</button>
				<button type="button" className="status-page__text-button" onClick={onCancel}>
					{copy.cancelSelection}
				</button>
			</div>
		</section>
	);
}
