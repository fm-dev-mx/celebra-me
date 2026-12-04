/**
 * Photo challenges for the guest upload page: a fixed list of ten per event type and
 * three medals. Pure data and builders; progress lives only on the guest's phone
 * (see `client/challenge-store.ts`), so nothing here promises a prize or a ranking.
 */

import type { EventType } from '@/lib/theme/theme-contract';

export type MemoriesChallengeListKey = 'xv' | 'boda' | 'bautizo' | 'general';

export interface MemoriesChallenge {
	/** Stable id saved on the guest's phone; never renumber an existing one. */
	id: string;
	text: string;
}

export interface MemoriesChallengeMedal {
	id: 'bronce' | 'plata' | 'oro';
	label: string;
	goal: number;
}

export const MEMORIES_CHALLENGE_MEDALS: readonly MemoriesChallengeMedal[] = [
	{ id: 'bronce', label: 'Bronce', goal: 2 },
	{ id: 'plata', label: 'Plata', goal: 5 },
	{ id: 'oro', label: 'Oro', goal: 10 },
];

type Template = { id: string; text: string | ((honoree: string) => string) };

/** Who the challenge names when the invitation gives no name. */
const HONOREE_FALLBACK: Record<MemoriesChallengeListKey, string> = {
	xv: 'la quinceañera',
	boda: 'los novios',
	bautizo: 'el bebé',
	general: 'el festejado',
};

/**
 * Challenges that work at any moment come first, so Bronce and Plata are reachable at
 * any party; moments that some events skip (the waltz, the first dance) close each list.
 */
const LISTS: Record<MemoriesChallengeListKey, readonly Template[]> = {
	xv: [
		{ id: 'mesa-selfie', text: 'Selfie con toda su mesa' },
		{ id: 'con-festejado', text: (name) => `Una foto con ${name}` },
		{ id: 'decoracion', text: 'Un detalle de la decoración que le encantó' },
		{ id: 'caras-chistosas', text: 'Su mesa haciendo caras chistosas' },
		{ id: 'otra-mesa', text: 'Foto con alguien de otra mesa' },
		{ id: 'espontanea', text: 'Una foto espontánea, sin poses' },
		{ id: 'paso-baile', text: 'Su mejor paso de baile en video' },
		{ id: 'pista-llena', text: 'Video corto de la pista llena' },
		{ id: 'vals', text: 'El vals' },
		{ id: 'momento-especial', text: 'Un momento especial: brindis, pastel o sorpresa' },
	],
	boda: [
		{ id: 'mesa-selfie', text: 'Selfie con toda su mesa' },
		{ id: 'con-festejado', text: (names) => `Una foto con ${names}` },
		{ id: 'decoracion', text: 'Un detalle de la decoración' },
		{ id: 'anillos-ramo', text: 'Los anillos o el ramo de cerca' },
		{ id: 'caras-chistosas', text: 'Su mesa haciendo caras chistosas' },
		{ id: 'otra-mesa', text: 'Foto con alguien de otra mesa' },
		{ id: 'espontanea', text: 'Una foto espontánea, sin poses' },
		{ id: 'buenos-deseos', text: 'Video corto con sus buenos deseos para los novios' },
		{ id: 'pista-llena', text: 'Video corto de la pista llena' },
		{ id: 'primer-baile', text: 'El primer baile' },
	],
	bautizo: [
		{ id: 'con-quienes-vino', text: 'Selfie con quienes vino' },
		{ id: 'con-festejado', text: (name) => `Una foto con ${name}` },
		{ id: 'padrinos', text: (name) => `${capitalize(name)} con sus padrinos` },
		{ id: 'detalles-bebe', text: 'Manitas, zapatitos o ropón de cerca' },
		{ id: 'decoracion', text: 'Un detalle de la decoración' },
		{ id: 'espontanea', text: 'Una foto espontánea, sin poses' },
		{ id: 'tierna', text: 'La foto más tierna del día' },
		{ id: 'grupo-grande', text: 'La foto de grupo más grande que logre' },
		{ id: 'buenos-deseos', text: (name) => `Video corto con buenos deseos para ${name}` },
		{ id: 'ceremonia', text: 'Un momento de la ceremonia (sin flash, si se permite)' },
	],
	general: [
		{ id: 'mesa-selfie', text: 'Selfie con toda su mesa' },
		{ id: 'con-festejado', text: (name) => `Una foto con ${name}` },
		{ id: 'decoracion', text: 'Un detalle de la decoración' },
		{ id: 'caras-chistosas', text: 'Su mesa haciendo caras chistosas' },
		{ id: 'otra-mesa', text: 'Foto con alguien de otra mesa' },
		{ id: 'espontanea', text: 'Una foto espontánea, sin poses' },
		{ id: 'grupo-grande', text: 'La foto de grupo más grande que logre' },
		{ id: 'buenos-deseos', text: (name) => `Video corto con buenos deseos para ${name}` },
		{ id: 'momento-alegre', text: 'Video corto del momento más alegre' },
		{ id: 'momento-especial', text: 'Un momento especial: brindis, pastel o sorpresa' },
	],
};

function capitalize(text: string): string {
	return text.charAt(0).toUpperCase() + text.slice(1);
}

export function resolveMemoriesChallengeListKey(
	eventType: EventType | null | undefined,
): MemoriesChallengeListKey {
	if (eventType === 'xv' || eventType === 'boda' || eventType === 'bautizo') return eventType;
	return 'general';
}

/** The ten challenges for an event, naming the honoree when the invitation gives one. */
export function buildMemoriesChallenges(input: {
	eventType: EventType | null | undefined;
	honoree: string | null | undefined;
}): MemoriesChallenge[] {
	const key = resolveMemoriesChallengeListKey(input.eventType);
	const honoree = input.honoree?.trim() || HONOREE_FALLBACK[key];
	return LISTS[key].map((template) => ({
		id: template.id,
		text: typeof template.text === 'function' ? template.text(honoree) : template.text,
	}));
}

export interface MemoriesChallengeProgress {
	done: number;
	total: number;
	/** Highest medal already earned. */
	medal: MemoriesChallengeMedal | null;
	/** Next medal to aim for; null once Oro is earned. */
	next: MemoriesChallengeMedal | null;
}

export function describeMemoriesChallengeProgress(
	done: number,
	total: number,
): MemoriesChallengeProgress {
	const count = Math.max(0, Math.min(done, total));
	const reachable = MEMORIES_CHALLENGE_MEDALS.filter((medal) => medal.goal <= total);
	let medal: MemoriesChallengeMedal | null = null;
	let next: MemoriesChallengeMedal | null = null;
	for (const candidate of reachable) {
		if (count >= candidate.goal) medal = candidate;
		else if (!next) next = candidate;
	}
	return { done: count, total, medal, next };
}
