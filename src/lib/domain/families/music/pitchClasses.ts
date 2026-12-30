import { CHROMATIC_NOTES, pitchOfMidi, type PitchName } from '../../music/types';
import type { Family, Member } from '../core/types';

export type PitchClassIndex = { pitches: readonly PitchName[] };
export type PitchClassMember = Member & { id: PitchName };

const MIN_MIDI = 0;
const MAX_MIDI = 127;

const isObject = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

const isPitch = (value: unknown): value is PitchName =>
	CHROMATIC_NOTES.some((pitch) => pitch === value);

function indexProblem(index: unknown): string | null {
	const problem = 'pitch-classes requires a non-empty list of canonical pitches';
	if (!isObject(index) || !Array.isArray(index.pitches) || !index.pitches.length) return problem;
	for (const pitch of index.pitches) {
		if (!isPitch(pitch)) return problem;
	}
	return null;
}

function answer(payload: unknown): { midi: number } | null {
	if (!isObject(payload)) return null;
	const { midi } = payload;
	return typeof midi === 'number' && Number.isInteger(midi) && midi >= MIN_MIDI && midi <= MAX_MIDI
		? { midi }
		: null;
}

function named(payload: unknown): PitchClassMember | null {
	const note = answer(payload);
	return note && { id: pitchOfMidi(note.midi) };
}

export const pitchClasses: Family<PitchClassIndex, PitchClassMember> = {
	id: 'pitch-classes',
	indexProblem,
	members(index) {
		if (indexProblem(index) !== null) return [];
		return Array.from(new Set(index.pitches), (id) => ({ id }));
	},
	member(id) {
		return isPitch(id) ? { id } : null;
	},
	attributes: {},
	recognise(admitted, payload) {
		const note = named(payload);
		if (!note) return null;
		return admitted.find(({ id }) => id === note.id) ?? null;
	},
	heard({ pitches }, payload) {
		const note = named(payload);
		return note && pitches.includes(note.id) ? note : null;
	},
	named,
	confusion: () => null,
	answer
};
