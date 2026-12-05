import {
	useCallback,
	useEffect,
	useId,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
} from 'react';
import {
	isMemoriesCatalogVisibleStatus,
	type MemoriesGuestProfile,
	type MemoriesGuestQuota,
	type MemoriesMediaPublicItem,
	type MemoriesSpaceSummary,
} from '@/lib/memories/contract/catalog';
import { MEMORIES_DISPLAY_NAME_MAX_LENGTH } from '@/lib/memories/contract/limits';
import { MEMORIES_ALLOWED_MIME_TYPES } from '@/lib/memories/contract/media-policy';
import { buildMemoriesPublicPath } from '@/lib/memories/contract/private-request';
import { formatMemoriesDateTime, memoriesCaptureCopy as copy } from '@/lib/memories/copy';
import { createMemoriesGuestApi } from '@/lib/memories/client/api';
import {
	classifyTransportIssue,
	mapRequestIssue,
	memoriesIssueCopy,
	type MemoriesCaptureIssue,
} from '@/lib/memories/client/media-prep';
import type { MemoriesPutTransport } from '@/lib/memories/client/upload-pipeline';
import {
	MemoriesUploadQueue,
	isMemoriesQueueActive,
	type MemoriesQueueEntry,
} from '@/lib/memories/client/upload-queue';
import {
	buildMemoriesCalendarFile,
	downloadMemoriesCalendarFile,
} from '@/lib/memories/client/calendar';
import MemoriesUploadPanel from '@/components/memories/MemoriesUploadPanel';
import MemoriesUploadProgress, {
	isMemoriesRetryableEntry,
} from '@/components/memories/MemoriesUploadProgress';
import MemoriesGuestMemories from '@/components/memories/MemoriesGuestMemories';
import MemoriesRecoveryCodeCard from '@/components/memories/MemoriesRecoveryCodeCard';
import { MemoriesMedalIcon } from '@/components/memories/MemoriesChallenges';
import {
	describeMemoriesChallengeProgress,
	type MemoriesChallenge,
	type MemoriesChallengeMedal,
} from '@/lib/memories/challenges';
import { memoriesChallengesCopy as challengesCopy } from '@/lib/memories/copy';
import {
	canKeepMemoriesChallengeProgress,
	loadMemoriesChallengeProgress,
	saveMemoriesChallengeProgress,
} from '@/lib/memories/client/challenge-store';

type CatalogItem = MemoriesMediaPublicItem;

type MemoriesCaptureProps = {
	space: MemoriesSpaceSummary;
	maxSessionVideos: number;
	readVideoDurationSeconds?: (file: File) => Promise<number>;
	optimizeImage?: (file: File, signal?: AbortSignal) => Promise<File>;
	putFile?: MemoriesPutTransport;
	/** Server-side reading at page load; the guest listing keeps it fresh. */
	eventFull?: boolean;
	/** The event's photo challenges; progress stays on the guest's phone. */
	challenges?: readonly MemoriesChallenge[];
};

const NO_CHALLENGES: readonly MemoriesChallenge[] = [];

type ChallengeNote = { done: number; total: number; earned: MemoriesChallengeMedal | null };

/** Progress line for «¡Gracias!»: a new medal is celebrated once, then the next goal. */
function ChallengeSummary({ note }: { note: ChallengeNote }) {
	const progress = describeMemoriesChallengeProgress(note.done, note.total);
	return (
		<div className="memories-challenges-summary">
			{note.earned ? (
				<p className="memories-challenges-summary__medal">
					<MemoriesMedalIcon medal={note.earned} earned size={40} />
					<strong>{challengesCopy.celebrate(note.earned.label)}</strong>
				</p>
			) : null}
			<p>
				{challengesCopy.summary(progress.done, progress.total)}
				{progress.next
					? ` ${challengesCopy.summaryNext(progress.next.goal - progress.done, progress.next.label)}`
					: null}
			</p>
		</div>
	);
}

const ACCEPT = Object.keys(MEMORIES_ALLOWED_MIME_TYPES).join(',');

type GuestStep = 1 | 2 | 3;

/**
 * What the island shows for the current queue: the step, which panel, and the
 * batch rows still worth a line. Pure, so the render stays a plain layout.
 */
function describeGuestView({
	entries,
	signedIn,
	uploadsOpen,
	eventFull,
}: {
	entries: readonly MemoriesQueueEntry[];
	signedIn: boolean;
	uploadsOpen: boolean;
	eventFull: boolean;
}) {
	const queued = entries.filter(
		(entry) => entry.status !== 'ready' && entry.status !== 'invalid',
	);
	const picked = entries.filter(
		(entry) => entry.status === 'ready' || entry.status === 'invalid',
	);
	const running = queued.some(
		(entry) => isMemoriesQueueActive(entry) || entry.status === 'waiting',
	);
	const batch = queued.length > 0;
	let panel: 'full' | 'upload' | 'batch' | null = null;
	if (signedIn && batch) panel = 'batch';
	else if (signedIn && uploadsOpen) panel = eventFull ? 'full' : 'upload';
	let step: GuestStep = 2;
	if (!signedIn) step = 1;
	else if (!running && queued.some(isSavedEntry)) step = 3;
	return {
		queued,
		picked,
		running,
		captionWarning: queued.some((entry) => entry.status === 'done' && !entry.captionSaved),
		retryable: uploadsOpen ? queued.filter(isMemoriesRetryableEntry) : [],
		// After the batch, rows stay only for files that need a word: failures and notes.
		progressEntries: running ? queued : queued.filter((entry) => !isSavedEntry(entry)),
		step,
		showSteps: uploadsOpen && panel !== 'full',
		panel,
	};
}

/** A file the space kept: confirmed, or done before the server reported a result. */
function isSavedEntry(entry: MemoriesQueueEntry): boolean {
	return entry.status === 'done' && (entry.result === 'accepted' || entry.result === null);
}

/**
 * Where the guest is: 1 names themself, 2 picks and uploads, 3 sees the result.
 * Announced as one line; focus moves to it when the step changes, not on page load.
 */
function Steps({
	step,
	skipNextFocus,
}: {
	step: GuestStep;
	/** Set when a stored session moves the guest ahead: that change is not theirs to follow. */
	skipNextFocus: { current: boolean };
}) {
	const ref = useRef<HTMLParagraphElement>(null);
	const shown = useRef<GuestStep>(step);
	useEffect(() => {
		const previous = shown.current;
		if (previous === step) return;
		shown.current = step;
		if (skipNextFocus.current) skipNextFocus.current = false;
		// Only a step forward takes the focus; step 3 focuses its own heading, and a retry that
		// goes back to step 2 leaves the focus on the summary until it returns.
		else if (step > previous && step !== 3) ref.current?.focus();
	}, [step, skipNextFocus]);
	const names = copy.stepNames;
	return (
		<nav className="memories-steps" aria-label={copy.stepsLabel}>
			<ol className="memories-steps__track" aria-hidden="true">
				{names.map((name, index) => (
					<li
						key={name}
						className={
							index + 1 < step
								? 'is-done'
								: index + 1 === step
									? 'is-current'
									: undefined
						}
					/>
				))}
			</ol>
			<p ref={ref} tabIndex={-1} className="memories-steps__label">
				{copy.stepCurrent(step, names.length, names[step - 1])}
			</p>
		</nav>
	);
}

function SessionIssue({ issue }: { issue: MemoriesCaptureIssue | null }) {
	if (!issue) return null;
	return (
		<p className="status-page__status status-page__status--error" role="alert">
			{memoriesIssueCopy(issue)}
		</p>
	);
}

function BeforeOpen({ space }: { space: MemoriesSpaceSummary }) {
	const addToCalendar = () => {
		const url = new URL(buildMemoriesPublicPath(space.publicSlug), window.location.origin);
		downloadMemoriesCalendarFile(
			buildMemoriesCalendarFile({
				uid: space.publicSlug,
				title: copy.calendarTitle(space.eventTitle),
				startsAt: space.uploadStartsAt,
				endsAt: space.uploadEndsAt,
				url: url.toString(),
			}),
			`recuerdos-${space.publicSlug}.ics`,
		);
	};
	return (
		<section className="memories-guest-before">
			<p>
				Podrá compartir sus fotos a partir del{' '}
				<strong>{formatMemoriesDateTime(space.uploadStartsAt, space.timeZone)}</strong>.
			</p>
			<button
				type="button"
				className="status-page__btn status-page__btn--outline"
				onClick={addToCalendar}
			>
				{copy.addToCalendar}
			</button>
		</section>
	);
}

function Onboarding({
	inputId,
	issue,
	onStart,
}: {
	inputId: string;
	issue: MemoriesCaptureIssue | null;
	onStart: (displayName: string) => Promise<void>;
}) {
	const [name, setName] = useState('');
	const [busy, setBusy] = useState(false);
	const inputRef = useRef<HTMLInputElement>(null);
	// A guest on a slow connection can type before the island hydrates; keep that text.
	useEffect(() => {
		const typed = inputRef.current?.value ?? '';
		if (typed) setName(typed);
	}, []);
	return (
		<form
			className="status-page__onboarding"
			aria-label={copy.onboardingSectionLabel}
			onSubmit={(event) => {
				event.preventDefault();
				if (!name.trim() || busy) return;
				setBusy(true);
				void onStart(name).finally(() => setBusy(false));
			}}
		>
			<label htmlFor={`${inputId}-new-display-name`}>{copy.displayNameLabel}</label>
			<input
				ref={inputRef}
				id={`${inputId}-new-display-name`}
				value={name}
				maxLength={MEMORIES_DISPLAY_NAME_MAX_LENGTH}
				autoComplete="nickname"
				autoCapitalize="words"
				enterKeyHint="next"
				aria-describedby={`${inputId}-name-help`}
				onChange={(event) => setName(event.target.value)}
			/>
			<p id={`${inputId}-name-help`} className="status-page__hint">
				{copy.welcomeNameHelp}
			</p>
			<button type="submit" className="status-page__btn" disabled={!name.trim() || busy}>
				{copy.continueLabel}
			</button>
			<SessionIssue issue={issue} />
		</form>
	);
}

function Identity({
	inputId,
	profile,
	issue,
	canLeave,
	onSave,
	onLeave,
}: {
	inputId: string;
	profile: MemoriesGuestProfile;
	issue: MemoriesCaptureIssue | null;
	/** False while files are still uploading under this session. */
	canLeave: boolean;
	onSave: (displayName: string) => Promise<boolean>;
	onLeave: () => Promise<void>;
}) {
	const [editing, setEditing] = useState(false);
	const [draft, setDraft] = useState(profile.displayName);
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
							disabled={!draft.trim()}
							onClick={() =>
								void onSave(draft).then((saved) => {
									if (saved) setEditing(false);
								})
							}
						>
							{copy.saveLabel}
						</button>
						<button type="button" onClick={() => setEditing(false)}>
							{copy.cancelNameChange}
						</button>
					</div>
				</>
			) : (
				<p className="status-page__identity-row">
					<span>
						{copy.sharingAs} <strong>{profile.displayName}</strong>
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
					{canLeave ? (
						<button
							type="button"
							className="status-page__text-button"
							onClick={() => {
								if (window.confirm(copy.leaveSessionConfirm)) void onLeave();
							}}
						>
							{copy.leaveSession}
						</button>
					) : null}
				</p>
			)}
			<SessionIssue issue={issue} />
		</section>
	);
}

function BatchSummary({
	entries,
	displayName,
	recoveryCode,
	captionWarning,
	onUploadMore,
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
	onRetryAll: (() => void) | null;
	retryableCount: number;
}) {
	const headingRef = useRef<HTMLHeadingElement>(null);
	useEffect(() => {
		headingRef.current?.focus();
	}, []);
	const saved = entries.filter(isSavedEntry).length;
	const failed = entries.length - saved;
	return (
		<section
			className={`status-page__success${saved > 0 ? '' : ' status-page__success--failed'}`}
			aria-live="polite"
		>
			{saved > 0 ? (
				<>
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
					<h2 ref={headingRef} tabIndex={-1}>
						{copy.thanks(displayName)}
					</h2>
					<p className="status-page__status" role="status">
						{copy.successCount(saved)}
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
				<div className="status-page__inline-actions">
					<button type="button" className="status-page__btn" onClick={onUploadMore}>
						{copy.uploadAnother}
					</button>
					<a href="#mis-recuerdos" className="status-page__btn status-page__btn--outline">
						{copy.viewMemories}
					</a>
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

function useUploadQueue(deps: ConstructorParameters<typeof MemoriesUploadQueue>[0]['deps']) {
	const queueRef = useRef<MemoriesUploadQueue | null>(null);
	if (!queueRef.current) {
		queueRef.current = new MemoriesUploadQueue({
			deps,
			isOnline: () => typeof navigator === 'undefined' || navigator.onLine !== false,
		});
	}
	const queue = queueRef.current;
	const snapshot = useSyncExternalStore(queue.subscribe, queue.getSnapshot, queue.getSnapshot);
	useEffect(() => {
		const online = () => queue.setOnline(true);
		const offline = () => queue.setOnline(false);
		// Some Android builds report a network switch here and not as `online`.
		const connection = (navigator as Navigator & { connection?: EventTarget }).connection;
		const changed = () => queue.setOnline(navigator.onLine !== false);
		window.addEventListener('online', online);
		window.addEventListener('offline', offline);
		connection?.addEventListener('change', changed);
		return () => {
			window.removeEventListener('online', online);
			window.removeEventListener('offline', offline);
			connection?.removeEventListener('change', changed);
			queue.dispose();
		};
	}, [queue]);
	return { queue, snapshot };
}

/** Guest island: name once, pick several files, follow each upload and see one's memories. */
export default function MemoriesCapture({
	space,
	maxSessionVideos,
	readVideoDurationSeconds,
	optimizeImage,
	putFile,
	eventFull: initialEventFull = false,
	challenges = NO_CHALLENGES,
}: MemoriesCaptureProps) {
	const inputId = useId();
	const api = useMemo(() => createMemoriesGuestApi(space.publicSlug), [space.publicSlug]);
	const uploadsOpen = space.windowState === 'open';
	const [sessionIssue, setSessionIssue] = useState<MemoriesCaptureIssue | null>(null);
	const [profile, setProfile] = useState<MemoriesGuestProfile | null>(null);
	const [recoveryCode, setRecoveryCode] = useState<string | null>(null);
	const [items, setItems] = useState<CatalogItem[]>([]);
	const [quota, setQuota] = useState<MemoriesGuestQuota | null>(null);
	const [eventFull, setEventFull] = useState(initialEventFull);
	const restoredSession = useRef(false);
	const { queue, snapshot } = useUploadQueue({
		api,
		putFile,
		optimizeImage,
		readVideoDurationSeconds,
	});
	const entries = snapshot.entries;
	const [challengeDoneIds, setChallengeDoneIds] = useState<string[]>([]);
	const [taggedChallengeIds, setTaggedChallengeIds] = useState<string[]>([]);
	const [challengeNote, setChallengeNote] = useState<ChallengeNote | null>(null);
	const [challengeProgressKept, setChallengeProgressKept] = useState(true);
	const batchTags = useRef<string[]>([]);
	/** True once the finished batch has been counted; cleared when a new upload runs. */
	const batchCounted = useRef(false);
	const challengeIds = useMemo(() => challenges.map((challenge) => challenge.id), [challenges]);

	// Read after hydration: the server render knows nothing of this phone.
	useEffect(() => {
		setChallengeDoneIds(loadMemoriesChallengeProgress(space.publicSlug, challengeIds));
		setChallengeProgressKept(canKeepMemoriesChallengeProgress());
	}, [space.publicSlug, challengeIds]);

	const saveChallenges = useCallback(
		(ids: readonly string[]) => {
			const ordered = challengeIds.filter((id) => ids.includes(id));
			setChallengeDoneIds(ordered);
			if (!saveMemoriesChallengeProgress(space.publicSlug, ordered)) {
				setChallengeProgressKept(false);
			}
			return ordered;
		},
		[challengeIds, space.publicSlug],
	);

	const toggleChallenge = (id: string) => {
		saveChallenges(
			challengeDoneIds.includes(id)
				? challengeDoneIds.filter((done) => done !== id)
				: [...challengeDoneIds, id],
		);
	};

	const loadItems = useCallback(async (): Promise<CatalogItem[]> => {
		try {
			const payload = await api.listItems();
			// A duplicate repeats a file the guest already has, so it gets no card of its own.
			const visible = payload.items.filter(
				(item) =>
					isMemoriesCatalogVisibleStatus(item.status) && item.status !== 'duplicate',
			);
			setItems(visible);
			setQuota(payload.quota);
			if (typeof payload.eventFull === 'boolean') setEventFull(payload.eventFull);
			return visible;
		} catch {
			// A later successful action refreshes the catalog.
			return [];
		}
	}, [api]);

	/**
	 * Confirms again the files a reload interrupted after their bytes arrived.
	 * Completion is idempotent, so a file another tab is confirming is safe.
	 */
	const settleValidating = useCallback(
		async (loaded: readonly CatalogItem[]) => {
			const pending = loaded.filter((item) => item.status === 'validating');
			if (pending.length === 0) return;
			const results = await Promise.allSettled(pending.map((item) => api.complete(item.id)));
			if (results.some((result) => result.status === 'fulfilled')) await loadItems();
		},
		[api, loadItems],
	);

	useEffect(() => {
		void (async () => {
			try {
				const existingProfile = await api.getSession();
				if (!existingProfile) return;
				restoredSession.current = true;
				setProfile(existingProfile);
				await settleValidating(await loadItems());
			} catch {
				setSessionIssue(classifyTransportIssue('unavailable'));
			}
		})();
		// The island mounts once per space.
	}, [api]);

	const doneCount = entries.filter((entry) => entry.status === 'done').length;
	useEffect(() => {
		if (doneCount > 0) void loadItems();
	}, [doneCount, loadItems]);

	const startSession = async (displayName: string) => {
		try {
			const created = await api.createSession(displayName);
			setProfile(created.profile);
			setSessionIssue(null);
			if (created.recoveryCode) setRecoveryCode(created.recoveryCode);
			await loadItems();
		} catch (error) {
			setSessionIssue(mapRequestIssue(error, 'unavailable'));
		}
	};

	const saveProfile = async (displayName: string): Promise<boolean> => {
		try {
			setProfile(await api.updateProfile(displayName));
			setSessionIssue(null);
			return true;
		} catch (error) {
			setSessionIssue(mapRequestIssue(error, 'unavailable'));
			return false;
		}
	};

	const leaveSession = async () => {
		try {
			await api.endSession();
		} catch (error) {
			setSessionIssue(mapRequestIssue(error, 'unavailable'));
			return;
		}
		queue.clearFinished();
		setProfile(null);
		setRecoveryCode(null);
		setItems([]);
		setQuota(null);
		setSessionIssue(null);
		// The next person on this phone must not inherit this batch's medal.
		setChallengeNote(null);
	};

	const rotateRecoveryCode = async (): Promise<string | null> => {
		try {
			return await api.rotateRecoveryCode();
		} catch {
			return null;
		}
	};

	const saveCaption = async (item: CatalogItem, caption: string): Promise<boolean> => {
		try {
			await api.updateCaption(item.id, caption);
			await loadItems();
			return true;
		} catch {
			return false;
		}
	};

	const deleteItem = async (item: CatalogItem): Promise<boolean> => {
		try {
			await api.deleteItem(item.id);
			await loadItems();
			return true;
		} catch {
			return false;
		}
	};

	const batchSaved = entries.some(
		(entry) => entry.status !== 'ready' && entry.status !== 'invalid' && isSavedEntry(entry),
	);
	const batchRunning = entries.some(
		(entry) => isMemoriesQueueActive(entry) || entry.status === 'waiting',
	);
	// Tags describe the picked files: once none is left to upload, they claim nothing.
	const hasPickedFiles = entries.some((entry) => entry.status === 'ready');
	useEffect(() => {
		if (!hasPickedFiles) setTaggedChallengeIds([]);
	}, [hasPickedFiles]);

	// The files the guest tagged count only once the batch kept at least one of them.
	useEffect(() => {
		if (batchRunning) {
			batchCounted.current = false;
			return;
		}
		if (!batchSaved || batchCounted.current || challenges.length === 0) return;
		batchCounted.current = true;
		const tags = batchTags.current;
		batchTags.current = [];
		const before = describeMemoriesChallengeProgress(
			challengeDoneIds.length,
			challenges.length,
		);
		const after = tags.length
			? saveChallenges([...challengeDoneIds, ...tags])
			: challengeDoneIds;
		const progress = describeMemoriesChallengeProgress(after.length, challenges.length);
		const earned = progress.medal && progress.medal !== before.medal ? progress.medal : null;
		// A retry finishing later keeps the medal this batch already celebrated.
		setChallengeNote((previous) => ({
			done: progress.done,
			total: progress.total,
			earned: earned ?? previous?.earned ?? null,
		}));
	}, [batchRunning, batchSaved, challenges.length, challengeDoneIds, saveChallenges]);

	if (space.windowState === 'before') return <BeforeOpen space={space} />;

	const {
		queued,
		picked,
		running,
		captionWarning,
		retryable,
		progressEntries,
		step,
		showSteps,
		panel,
	} = describeGuestView({ entries, signedIn: !!profile, uploadsOpen, eventFull });

	return (
		<div className="status-page__capture" data-capture="memories">
			{showSteps ? <Steps step={step} skipNextFocus={restoredSession} /> : null}
			{profile ? (
				<Identity
					inputId={inputId}
					profile={profile}
					issue={sessionIssue}
					canLeave={!running}
					onSave={saveProfile}
					onLeave={leaveSession}
				/>
			) : (
				<Onboarding inputId={inputId} issue={sessionIssue} onStart={startSession} />
			)}

			{panel === 'full' ? (
				<section className="memories-notice memories-notice--warning" role="status">
					<p>
						<strong>{copy.eventFullTitle}.</strong> {copy.eventFullBody}
					</p>
				</section>
			) : null}

			{panel === 'upload' ? (
				<MemoriesUploadPanel
					inputId={inputId}
					accept={ACCEPT}
					maxSessionVideos={maxSessionVideos}
					entries={picked}
					quota={quota}
					onFilesSelected={(files) => queue.add(files)}
					onRemove={(id) => queue.remove(id)}
					onStart={(caption) => {
						batchTags.current = taggedChallengeIds;
						queue.start(caption);
					}}
					onCancel={() => queue.cancelPending()}
					challenges={challenges}
					challengeDoneIds={challengeDoneIds}
					challengeProgressKept={challengeProgressKept}
					onToggleChallenge={toggleChallenge}
					taggedChallengeIds={taggedChallengeIds}
					onTagChallenges={setTaggedChallengeIds}
				/>
			) : null}

			{profile && panel === 'batch' ? (
				<>
					{!running ? (
						<BatchSummary
							entries={queued}
							displayName={profile.displayName}
							recoveryCode={recoveryCode}
							captionWarning={captionWarning}
							challengeNote={challengeNote}
							onUploadMore={() => {
								queue.clearFinished();
								setRecoveryCode(null);
								setChallengeNote(null);
							}}
							retryableCount={retryable.length}
							onRetryAll={
								retryable.length > 0
									? () => {
											for (const entry of retryable) queue.retry(entry.id);
										}
									: null
							}
						/>
					) : null}
					{progressEntries.length > 0 ? (
						<MemoriesUploadProgress
							entries={progressEntries}
							offline={snapshot.offline}
							// After the batch the summary retries every file at once.
							canRetry={uploadsOpen && running}
							onRetry={(id) => queue.retry(id)}
							onCancelPending={() => queue.cancelPending()}
						/>
					) : null}
				</>
			) : null}

			{profile ? (
				<MemoriesGuestMemories
					items={items}
					mediaUrl={api.itemMediaUrl}
					thumbnailUrl={(item) => api.itemThumbnailUrl(item.id)}
					onSaveCaption={saveCaption}
					onDelete={deleteItem}
					onRotateRecoveryCode={rotateRecoveryCode}
					codeOnScreen={!!recoveryCode && queued.length > 0 && !running}
				/>
			) : null}
		</div>
	);
}
