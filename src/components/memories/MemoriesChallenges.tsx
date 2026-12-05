import { useId, useState } from 'react';
import {
	MEMORIES_CHALLENGE_MEDALS,
	describeMemoriesChallengeProgress,
	type MemoriesChallenge,
	type MemoriesChallengeMedal,
} from '@/lib/memories/challenges';
import { memoriesChallengesCopy as copy } from '@/lib/memories/copy';
import MemoriesSheet from '@/components/memories/MemoriesSheet';

/** Challenges on the card before «Ver los 10 retos»: enough to start, short enough to fit. */
const COLLAPSED_COUNT = 2;

export function MemoriesMedalIcon({
	medal,
	earned,
	size = 28,
}: {
	medal: MemoriesChallengeMedal;
	earned: boolean;
	size?: number;
}) {
	return (
		<svg
			className={`memories-medal memories-medal--${medal.id}${earned ? ' is-earned' : ''}`}
			width={size}
			height={size}
			viewBox="0 0 32 32"
			aria-hidden="true"
		>
			<path className="memories-medal__ribbon" d="M10 2h5l3 9h-5zM22 2h-5l-3 9h5z" />
			<circle className="memories-medal__disc" cx="16" cy="20" r="9" />
			<path
				className="memories-medal__star"
				d="M16 15.2l1.45 2.95 3.25.47-2.35 2.3.55 3.23L16 22.6l-2.9 1.55.55-3.23-2.35-2.3 3.25-.47z"
			/>
		</svg>
	);
}

/** One line for the progress: what the next medal needs, or the finished set. */
export function memoriesChallengeProgressLine(done: number, total: number): string {
	const progress = describeMemoriesChallengeProgress(done, total);
	if (!progress.next) return copy.allDone(total);
	return copy.toNext(progress.done, progress.next.goal, progress.next.label);
}

/** The challenge checklist, shared by the card and its sheet. Fixed order: a box never moves. */
function ChallengeList({
	challenges,
	done,
	onToggle,
	label,
}: {
	challenges: readonly MemoriesChallenge[];
	done: ReadonlySet<string>;
	onToggle: (id: string) => void;
	label: string;
}) {
	return (
		<ul className="memories-challenges__list" aria-label={label}>
			{challenges.map((challenge) => (
				<li key={challenge.id}>
					<label className="memories-challenges__item">
						<input
							type="checkbox"
							checked={done.has(challenge.id)}
							onChange={() => onToggle(challenge.id)}
						/>
						<span className="memories-challenges__check" aria-hidden="true" />
						<span>{challenge.text}</span>
					</label>
				</li>
			))}
		</ul>
	);
}

function MedalTrack({ medals, done }: { medals: readonly MemoriesChallengeMedal[]; done: number }) {
	return (
		<ol className="memories-challenges__medals" aria-label={copy.medalTrack}>
			{medals.map((medal) => {
				const earned = done >= medal.goal;
				return (
					<li key={medal.id} aria-label={copy.medalGoal(medal.label, medal.goal, earned)}>
						<MemoriesMedalIcon medal={medal} earned={earned} />
					</li>
				);
			})}
		</ol>
	);
}

/**
 * Challenge card under the file picker: the first few challenges, the progress to the next
 * medal, and a sheet with the whole list. The progress line is the only live text.
 */
export default function MemoriesChallenges({
	challenges,
	doneIds,
	progressKept = true,
	onToggle,
}: {
	challenges: readonly MemoriesChallenge[];
	doneIds: readonly string[];
	/** False when the browser blocks storage: the sheet must not promise to keep it. */
	progressKept?: boolean;
	onToggle: (id: string) => void;
}) {
	const baseId = useId();
	const [open, setOpen] = useState(false);
	if (challenges.length === 0) return null;
	const done = new Set(doneIds);
	const progress = describeMemoriesChallengeProgress(done.size, challenges.length);
	const medals = MEMORIES_CHALLENGE_MEDALS.filter((medal) => medal.goal <= challenges.length);
	const nextGoal = progress.next?.goal ?? challenges.length;
	const line = memoriesChallengeProgressLine(progress.done, challenges.length);
	const bar = (
		<progress value={Math.min(progress.done, nextGoal)} max={nextGoal} aria-hidden="true" />
	);
	return (
		<section className="memories-challenges" aria-labelledby={`${baseId}-title`}>
			<div className="memories-challenges__head">
				<h3 id={`${baseId}-title`}>{copy.title}</h3>
				<MedalTrack medals={medals} done={progress.done} />
			</div>
			<div className="memories-challenges__progress">
				<p aria-live="polite">{line}</p>
				{bar}
			</div>
			<ChallengeList
				challenges={challenges.slice(0, COLLAPSED_COUNT)}
				done={done}
				onToggle={onToggle}
				label={copy.listLabel}
			/>
			{challenges.length > COLLAPSED_COUNT ? (
				<button
					type="button"
					className="status-page__text-button memories-challenges__more"
					aria-haspopup="dialog"
					onClick={() => setOpen(true)}
				>
					{copy.showAll(challenges.length)}
				</button>
			) : null}
			{open ? (
				<MemoriesSheet title={copy.title} onClose={() => setOpen(false)}>
					<div className="memories-challenges memories-challenges--sheet">
						<div className="memories-challenges__head">
							<p className="memories-challenges__sheet-line">{line}</p>
							<MedalTrack medals={medals} done={progress.done} />
						</div>
						<div className="memories-challenges__progress">{bar}</div>
						<ChallengeList
							challenges={challenges}
							done={done}
							onToggle={onToggle}
							label={copy.listLabel}
						/>
						<p className="status-page__hint">
							{progressKept ? copy.intro : copy.introNotKept}
						</p>
					</div>
					<button
						type="button"
						className="status-page__btn status-page__btn--outline"
						onClick={() => setOpen(false)}
					>
						{copy.done}
					</button>
				</MemoriesSheet>
			) : null}
		</section>
	);
}

/** Photo tips, formats and privacy, behind one link so they never push the upload down. */
export function MemoriesPhotoTips({ limits, privacy }: { limits: string; privacy: string }) {
	const [open, setOpen] = useState(false);
	return (
		<>
			<button
				type="button"
				className="status-page__text-button memories-tips__open"
				aria-haspopup="dialog"
				onClick={() => setOpen(true)}
			>
				{copy.tipsTitle}
			</button>
			{open ? (
				<MemoriesSheet title={copy.tipsTitle} onClose={() => setOpen(false)}>
					<ul className="memories-tips">
						{copy.tips.map((tip) => (
							<li key={tip}>{tip}</li>
						))}
					</ul>
					<p className="status-page__hint">{limits}</p>
					<p className="status-page__hint">{privacy}</p>
					<button
						type="button"
						className="status-page__btn status-page__btn--outline"
						onClick={() => setOpen(false)}
					>
						{copy.done}
					</button>
				</MemoriesSheet>
			) : null}
		</>
	);
}

/** Pending challenges shown as chips before «Ver todos». */
const TAGGER_COLLAPSED_COUNT = 3;

/**
 * In review: the guest may say which pending challenges these files meet, one tap each.
 * They are ticked only once the batch saves something, so a failed upload claims nothing.
 */
export function MemoriesChallengeTagger({
	challenges,
	doneIds,
	taggedIds,
	onChange,
}: {
	challenges: readonly MemoriesChallenge[];
	doneIds: readonly string[];
	taggedIds: readonly string[];
	onChange: (ids: string[]) => void;
}) {
	const titleId = useId();
	const [expanded, setExpanded] = useState(false);
	const pending = challenges.filter((challenge) => !doneIds.includes(challenge.id));
	if (pending.length === 0) return null;
	const tagged = new Set(taggedIds);
	const shown = expanded ? pending : pending.slice(0, TAGGER_COLLAPSED_COUNT);
	return (
		<div className="memories-challenges-tagger" role="group" aria-labelledby={titleId}>
			<p id={titleId} className="memories-challenges-tagger__title">
				{copy.tagTitle}
			</p>
			<ul className="memories-challenges-tagger__chips">
				{shown.map((challenge) => (
					<li key={challenge.id}>
						<button
							type="button"
							className="memories-challenges-tagger__chip"
							aria-pressed={tagged.has(challenge.id)}
							onClick={() =>
								onChange(
									tagged.has(challenge.id)
										? taggedIds.filter((id) => id !== challenge.id)
										: [...taggedIds, challenge.id],
								)
							}
						>
							{challenge.text}
						</button>
					</li>
				))}
				{!expanded && pending.length > TAGGER_COLLAPSED_COUNT ? (
					<li>
						<button
							type="button"
							className="memories-challenges-tagger__chip memories-challenges-tagger__chip--more"
							onClick={() => setExpanded(true)}
						>
							{copy.tagMore}
						</button>
					</li>
				) : null}
			</ul>
		</div>
	);
}
