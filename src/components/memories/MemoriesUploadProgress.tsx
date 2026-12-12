import { useCaptureCopy } from '@/components/memories/capture-copy';
import { memoriesCaptureCopy as copy } from '@/lib/memories/copy';
import { memoriesIssueCopy } from '@/lib/memories/client/media-prep';
import { isMemoriesQueueActive, type MemoriesQueueEntry } from '@/lib/memories/client/upload-queue';
import {
	isMemoriesVideoMime,
	resolveMemoriesFileMimeType,
} from '@/lib/memories/contract/media-policy';
import { usePreviewUrls } from '@/components/memories/use-preview-urls';

type Props = {
	entries: readonly MemoriesQueueEntry[];
	offline: boolean;
	canRetry: boolean;
	onRetry: (id: string) => void;
	onCancelPending: () => void;
};

/** Share of the batch already sent: finished files count whole, the uploading one by its bytes. */
function batchPercent(entries: readonly MemoriesQueueEntry[]): number {
	if (entries.length === 0) return 0;
	const sum = entries.reduce((total, entry) => {
		if (entry.status === 'done' || entry.status === 'failed') return total + 1;
		if (entry.status === 'uploading' || entry.status === 'confirming')
			return total + Math.min(1, Math.max(0, entry.progress));
		return total;
	}, 0);
	return Math.round((sum / entries.length) * 100);
}

function Thumb({ entry, url }: { entry: MemoriesQueueEntry; url: string | undefined }) {
	const video = isMemoriesVideoMime(resolveMemoriesFileMimeType(entry.file) ?? entry.file.type);
	return (
		<span className="memories-upload-row__thumb" aria-hidden="true">
			{url && !video ? <img src={url} alt="" /> : null}
			{video ? <span className="memories-tile__play" /> : null}
		</span>
	);
}

/** Issues a retry can fix; the rest need a different file or are final. */
const RETRYABLE = new Set([
	'rate_limited',
	'uploads_in_progress',
	'sign_failed',
	'put_failed',
	'network_failed',
	'upload_expired',
	'unavailable',
]);

/** A failed file the guest can send again as it is. */
export function isMemoriesRetryableEntry(entry: MemoriesQueueEntry): boolean {
	return entry.status === 'failed' && !!entry.issue && RETRYABLE.has(entry.issue);
}

function savedLabel(entry: MemoriesQueueEntry): string | null {
	if (entry.result === 'rejected') return copy.completionRejected;
	if (entry.result === 'duplicate') return copy.duplicate;
	if (entry.result === 'deleted') return copy.deleted;
	return null;
}

function EntryStatus({
	entry,
	canRetry,
	onRetry,
}: {
	entry: MemoriesQueueEntry;
	canRetry: boolean;
	onRetry: (id: string) => void;
}) {
	const { statusDone } = useCaptureCopy();
	if (entry.status === 'failed' && entry.issue) {
		return (
			<>
				<p
					className="memories-upload-row__status memories-upload-row__status--error"
					role="alert"
				>
					{memoriesIssueCopy(entry.issue)}
				</p>
				{canRetry && RETRYABLE.has(entry.issue) ? (
					<button
						type="button"
						className="status-page__btn status-page__btn--outline memories-upload-row__retry"
						onClick={() => onRetry(entry.id)}
					>
						{copy.retry}
					</button>
				) : null}
			</>
		);
	}
	if (entry.status === 'done') {
		const note = savedLabel(entry);
		return (
			<p
				className={`memories-upload-row__status${note ? ' memories-upload-row__status--error' : ' memories-upload-row__status--done'}`}
			>
				{note ?? statusDone}
			</p>
		);
	}
	if (entry.status === 'uploading') {
		const percent = Math.round(entry.progress * 100);
		return (
			<progress
				className="memories-upload-row__bar"
				value={percent}
				max={100}
				aria-label={`${entry.file.name}: ${percent} %`}
			/>
		);
	}
	const label =
		entry.status === 'optimizing'
			? copy.statusOptimizing
			: entry.status === 'confirming'
				? copy.statusConfirming
				: entry.status === 'preparing'
					? copy.statusPreparing
					: copy.statusWaiting;
	return <p className="memories-upload-row__status">{label}</p>;
}

/** Per-file progress for a batch, with the total on top and a retry per failed file. */
export default function MemoriesUploadProgress({
	entries,
	offline,
	canRetry,
	onRetry,
	onCancelPending,
}: Props) {
	const total = entries.length;
	const finished = entries.filter(
		(entry) => entry.status === 'done' || entry.status === 'failed',
	).length;
	const running = entries.some(
		(entry) => isMemoriesQueueActive(entry) || entry.status === 'waiting',
	);
	const waiting = entries.some((entry) => entry.status === 'waiting');
	const percent = batchPercent(entries);
	const urls = usePreviewUrls(entries);

	return (
		<section
			className="memories-upload-progress"
			aria-label={copy.progressTitle(finished, total)}
		>
			{running ? (
				<div className="memories-upload-progress__head" aria-live="polite">
					<div className="memories-upload-progress__title">
						<h2>{copy.progressTitle(Math.min(finished + 1, total), total)}</h2>
						<span aria-hidden="true">{copy.progressPercent(percent)}</span>
					</div>
					<progress
						value={percent}
						max={100}
						aria-label={`${copy.progressTitle(finished, total)}: ${copy.progressPercent(percent)}`}
					/>
					<p>{copy.keepOpen}</p>
				</div>
			) : null}
			{offline ? (
				<p className="memories-notice memories-notice--warning" role="status">
					{copy.offline}
				</p>
			) : null}
			<ul className="memories-upload-progress__list">
				{entries.map((entry) => (
					<li
						key={entry.id}
						className={`memories-upload-row memories-upload-row--${entry.status}`}
					>
						<Thumb entry={entry} url={urls[entry.id]} />
						<span className="memories-upload-row__name">{entry.file.name}</span>
						<EntryStatus entry={entry} canRetry={canRetry} onRetry={onRetry} />
					</li>
				))}
			</ul>
			{waiting ? (
				<button
					type="button"
					className="status-page__text-button"
					onClick={onCancelPending}
				>
					{copy.cancelPending}
				</button>
			) : null}
		</section>
	);
}
