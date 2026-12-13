import { useCaptureCopy } from '@/components/memories/capture-copy';
import { useEffect, useRef, useState } from 'react';
import type { MemoriesGuestProfile } from '@/lib/memories/contract/catalog';
import { MEMORIES_DISPLAY_NAME_MAX_LENGTH } from '@/lib/memories/contract/limits';
import {
	memoriesCaptureCopy as copy,
	memoriesChallengesCopy as challengesCopy,
} from '@/lib/memories/copy';
import { memoriesIssueCopy, type MemoriesCaptureIssue } from '@/lib/memories/client/media-prep';
import type { MemoriesQueueEntry } from '@/lib/memories/client/upload-queue';
import MemoriesRecoveryCodeCard from '@/components/memories/MemoriesRecoveryCodeCard';
import { MemoriesMedalIcon } from '@/components/memories/MemoriesChallenges';
import {
	MEMORIES_CHALLENGE_MEDALS,
	describeMemoriesChallengeProgress,
	type MemoriesChallengeMedal,
} from '@/lib/memories/challenges';

// The guest island's pieces: who is sharing, the two tabs, and «¡Gracias!».

export type GuestView = 'share' | 'mine';

export type ChallengeNote = { done: number; total: number; earned: MemoriesChallengeMedal | null };

/** The medals of this event's challenge list, earned ones lit: «¡Gracias!» opens with them. */
function MedalRow({ note }: { note: ChallengeNote }) {
	const medals = MEMORIES_CHALLENGE_MEDALS.filter((medal) => medal.goal <= note.total);
	return (
		<span className="memories-challenges-summary__medals" aria-hidden="true">
			{medals.map((medal) => (
				<MemoriesMedalIcon
					key={medal.id}
					medal={medal}
					earned={note.done >= medal.goal}
					size={40}
				/>
			))}
		</span>
	);
}

/** One progress line for «¡Gracias!»: a new medal is celebrated once, then the next goal. */
function ChallengeSummary({ note }: { note: ChallengeNote }) {
	const progress = describeMemoriesChallengeProgress(note.done, note.total);
	const next = progress.next
		? challengesCopy.summaryNext(progress.next.goal - progress.done, progress.next.label)
		: null;
	return (
		<p className="memories-challenges-summary">
			{note.earned ? (
				<strong>{challengesCopy.celebrate(note.earned.label)}</strong>
			) : (
				challengesCopy.summary(progress.done, progress.total)
			)}
			{next ? ` ${next}` : null}
		</p>
	);
}

/** A file the space kept: confirmed, or done before the server reported a result. */
export function isSavedEntry(entry: MemoriesQueueEntry): boolean {
	return entry.status === 'done' && (entry.result === 'accepted' || entry.result === null);
}

/** «Compartir» and «Mis recuerdos»: one tab list, arrow keys move between the two. */
export function GuestTabs({
	baseId,
	view,
	count,
	onChange,
}: {
	baseId: string;
	view: GuestView;
	count: number;
	onChange: (view: GuestView) => void;
}) {
	const refs = useRef<Partial<Record<GuestView, HTMLButtonElement | null>>>({});
	const views: readonly GuestView[] = ['share', 'mine'];
	return (
		<div className="memories-tabs" role="tablist" aria-label={copy.tabsLabel}>
			{views.map((tab) => (
				<button
					key={tab}
					ref={(element) => {
						refs.current[tab] = element;
					}}
					type="button"
					role="tab"
					id={`${baseId}-tab-${tab}`}
					aria-selected={view === tab}
					aria-controls={`${baseId}-panel`}
					tabIndex={view === tab ? 0 : -1}
					className="memories-tabs__tab"
					onClick={() => onChange(tab)}
					onKeyDown={(event) => {
						if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
						event.preventDefault();
						const next: GuestView =
							event.key === 'Home'
								? 'share'
								: event.key === 'End'
									? 'mine'
									: tab === 'share'
										? 'mine'
										: 'share';
						onChange(next);
						refs.current[next]?.focus();
					}}
				>
					{tab === 'share' ? copy.tabShare : copy.myMemories}
					{tab === 'mine' && count > 0 ? (
						<span className="memories-tabs__count">{count}</span>
					) : null}
				</button>
			))}
		</div>
	);
}

export function SessionIssue({ issue }: { issue: MemoriesCaptureIssue | null }) {
	if (!issue) return null;
	return (
		<p className="status-page__status status-page__status--error" role="alert">
			{memoriesIssueCopy(issue)}
		</p>
	);
}

export function Identity({
	inputId,
	profile,
	issue,
	canLeave,
	onSave,
	onLeave,
}: {
	inputId: string;
	/** Nothing renders before the guest names themself. */
	profile: MemoriesGuestProfile | null;
	issue: MemoriesCaptureIssue | null;
	/** False while files are still uploading under this session. */
	canLeave: boolean;
	onSave: (displayName: string) => Promise<boolean>;
	onLeave: () => Promise<void>;
}) {
	const [editing, setEditing] = useState(false);
	const { leaveSessionConfirm } = useCaptureCopy();
	const [draft, setDraft] = useState(profile?.displayName ?? '');
	if (!profile) return null;
	return (
		<section className="status-page__identity" aria-label={copy.profileSectionLabel}>
			{editing ? (
				<>
					<label htmlFor={`${inputId}-display-name`}>{copy.displayNameLabel}</label>
					<div className="status-page__inline-controls">
						<input
							id={`${inputId}-display-name`}
							value={draft}
							maxLength={MEMORIES_DISPLAY_NAME_MAX_LENGTH}
							onChange={(event) => setDraft(event.target.value)}
						/>
						<button
							type="button"
							className="status-page__btn"
							disabled={!draft.trim()}
							onClick={() =>
								void onSave(draft).then((saved) => {
									if (saved) setEditing(false);
								})
							}
						>
							{copy.saveLabel}
						</button>
						<button
							type="button"
							className="status-page__text-button"
							onClick={() => setEditing(false)}
						>
							{copy.cancelNameChange}
						</button>
					</div>
					{canLeave ? (
						<button
							type="button"
							className="status-page__text-button"
							onClick={() => {
								if (window.confirm(leaveSessionConfirm)) void onLeave();
							}}
						>
							{copy.leaveSession}
						</button>
					) : null}
				</>
			) : (
				<p className="status-page__identity-row">
					<span>
						{copy.greeting} <strong>{profile.displayName}</strong>
					</span>
					<button
						type="button"
						className="status-page__text-button"
						onClick={() => {
							setDraft(profile.displayName);
							setEditing(true);
						}}
					>
						{copy.changeName}
					</button>
				</p>
			)}
			<SessionIssue issue={issue} />
		</section>
	);
}

export function BatchSummary({
	entries,
	displayName,
	recoveryCode,
	captionWarning,
	onUploadMore,
	onViewMemories,
	onRetryAll,
	retryableCount,
	challengeNote,
}: {
	challengeNote: ChallengeNote | null;
	entries: readonly MemoriesQueueEntry[];
	displayName: string;
	recoveryCode: string | null;
	captionWarning: boolean;
	onUploadMore: () => void;
	onViewMemories: () => void;
	onRetryAll: (() => void) | null;
	retryableCount: number;
}) {
	const headingRef = useRef<HTMLHeadingElement>(null);
	useEffect(() => {
		headingRef.current?.focus();
	}, []);
	const { successCount } = useCaptureCopy();
	const saved = entries.filter(isSavedEntry).length;
	const failed = entries.length - saved;
	return (
		<section
			className={`status-page__success${saved > 0 ? '' : ' status-page__success--failed'}`}
		>
			{saved > 0 ? (
				<>
					{challengeNote ? (
						<MedalRow note={challengeNote} />
					) : (
						<span className="status-page__success-mark" aria-hidden="true">
							<svg width="28" height="28" viewBox="0 0 24 24" fill="none">
								<path
									d="M5 12.5l4.5 4.5L19 7.5"
									stroke="currentColor"
									strokeWidth="2.2"
									strokeLinecap="round"
									strokeLinejoin="round"
								/>
							</svg>
						</span>
					)}
					<h2 ref={headingRef} tabIndex={-1}>
						{copy.thanks(displayName)}
					</h2>
					<p className="status-page__status" role="status">
						{successCount(saved)}
					</p>
				</>
			) : (
				<h2 ref={headingRef} tabIndex={-1}>
					{copy.noneSaved}
				</h2>
			)}
			{saved > 0 && challengeNote ? <ChallengeSummary note={challengeNote} /> : null}
			{saved > 0 && failed > 0 ? <p>{copy.failedCount(failed)}</p> : null}
			{saved > 0 && onRetryAll ? (
				<button
					type="button"
					className="status-page__btn status-page__btn--outline"
					onClick={onRetryAll}
				>
					{copy.retryAll(retryableCount)}
				</button>
			) : null}
			{captionWarning ? (
				<p className="status-page__status status-page__status--warning" role="status">
					{copy.captionSaveFailed}
				</p>
			) : null}
			{saved > 0 ? <MemoriesRecoveryCodeCard recoveryCode={recoveryCode} /> : null}
			{saved > 0 ? (
				<div className="status-page__inline-actions status-page__success-actions">
					<button type="button" className="status-page__btn" onClick={onUploadMore}>
						{copy.uploadAnother}
					</button>
					<button
						type="button"
						className="status-page__btn status-page__btn--outline"
						onClick={onViewMemories}
					>
						{copy.viewMemories}
					</button>
				</div>
			) : (
				<div className="status-page__inline-actions">
					{onRetryAll ? (
						<button type="button" className="status-page__btn" onClick={onRetryAll}>
							{copy.retryAll(retryableCount)}
						</button>
					) : null}
					<button
						type="button"
						className="status-page__text-button"
						onClick={onUploadMore}
					>
						{copy.chooseOtherFiles}
					</button>
				</div>
			)}
		</section>
	);
}
