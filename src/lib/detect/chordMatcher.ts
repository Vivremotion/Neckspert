import type { PresenceEvent } from './noteTracker';

/** A chord the player may have played, as bare pitch: the lib knows no voicing or position. */
export interface ChordMatcherCandidate {
	id: string;
	midis: readonly number[];
	/**
	 * Optional label shared by equivalent candidates (e.g. every voicing of one chord): the
	 * margin is then computed between groups, not between candidates, so two voicings of the
	 * same chord never block each other.
	 */
	group?: string;
}

/** One candidate's reading of a presence frame. */
export interface ChordScore {
	id: string;
	/** 0..1: mean of the candidate's per-note scores. */
	score: number;
	/** Each candidate note's graded score, in the candidate's order. */
	notes: { midi: number; score: number; present: boolean }[];
}

/** What the matcher hears at a frame: the retained candidate, or null, with every score. */
export interface ChordDecision {
	time: number;
	decided: string | null;
	/** The winning candidate's `group`, when candidates carry one. */
	decidedGroup: string | null;
	scores: ChordScore[];
}

export interface ChordMatcherParams {
	/**
	 * A candidate decides when its mean note score reaches this (default 0.66: two thirds of the
	 * notes clearly heard).
	 */
	threshold?: number;
	/** …and beats the runner-up by this much (default 0.1). */
	margin?: number;
	/**
	 * The contrast scale: a note's `contrastDb` maps linearly to 0..1 over this many dB (default 40).
	 * Measured on real DI: detected notes ~41 dB, crushed notes (a power chord's fifth) ~33 dB,
	 * never-played notes ~7 dB — so the 30–40 dB band separates "crushed but there" from
	 * "absent"; 40 measured best on corpus/raw (87.5% vs 84.4% at 30).
	 */
	contrastScaleDb?: number;
	/**
	 * Frames pooled by max contrastDb per note over this many ms (default 250): a strummed
	 * chord's notes do not all appear in the same frame.
	 */
	poolMs?: number;
}

export interface ChordMatcher {
	/** The candidates to recognize; replace wholesale when the round's expectation changes. */
	candidates: ChordMatcherCandidate[];
	/** Feeds one presence frame from the note tracker. */
	push(frame: PresenceEvent): void;
	on(event: 'decision', fn: (d: ChordDecision) => void): () => void;
	reset(): void;
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/**
 * Chord matching on the note tracker's output — the second lib of `src/lib/detect`. Pure: no
 * audio, no rounds, no domain. Each presence frame is pooled (max contrastDb per note over
 * `poolMs`), every candidate is scored note by note — a present note scores 1, a crushed note
 * (explained as a partial of a lower played note) still scores from its contrastDb — and the
 * candidate with the best mean score decides when it clears `threshold` and beats the
 * runner-up by `margin`. The app decides when a decision is final; the lib only says what it
 * hears.
 */
export function createChordMatcher(params: ChordMatcherParams = {}): ChordMatcher {
	const { threshold = 0.66, margin = 0.1, contrastScaleDb = 40, poolMs = 250 } = params;
	let candidates: ChordMatcherCandidate[] = [];
	const listeners = new Set<(d: ChordDecision) => void>();
	/** Frames of the pool, oldest first. */
	let pool: PresenceEvent[] = [];

	function pooled(time: number): Map<number, { contrastDb: number; present: boolean }> {
		while (pool.length > 0 && pool[0].time < time - poolMs / 1000) pool.shift();
		// Median contrastDb per note over the pool, and present when a majority of frames had it:
		// the median ignores the attack transient's broadband spike, which a max would keep.
		const byMidi = new Map<number, { contrasts: number[]; presentCount: number }>();
		for (const frame of pool) {
			for (const n of frame.notes) {
				const cur = byMidi.get(n.midi) ?? { contrasts: [], presentCount: 0 };
				cur.contrasts.push(n.contrastDb);
				if (n.present) cur.presentCount++;
				byMidi.set(n.midi, cur);
			}
		}
		const out = new Map<number, { contrastDb: number; present: boolean }>();
		for (const [midi, cur] of byMidi) {
			const sorted = [...cur.contrasts].sort((a, b) => a - b);
			const median = sorted[sorted.length >> 1];
			out.set(midi, { contrastDb: median, present: cur.presentCount * 2 >= pool.length });
		}
		return out;
	}

	function score(
		pooledNotes: Map<number, { contrastDb: number; present: boolean }>,
		time: number
	): ChordDecision {
		const scores: ChordScore[] = candidates.map((c) => {
			const notes = c.midis.map((midi) => {
				const p = pooledNotes.get(midi);
				const contrastDb = p?.contrastDb ?? -Infinity;
				const score = p?.present ? 1 : clamp01(contrastDb / contrastScaleDb);
				return { midi, score, present: p?.present ?? false };
			});
			const score = notes.length === 0 ? 0 : notes.reduce((a, n) => a + n.score, 0) / notes.length;
			return { id: c.id, score, notes };
		});
		scores.sort((a, b) => b.score - a.score);
		const top = scores[0];
		// The margin is computed between groups when candidates carry one: two voicings of the
		// same chord must not block each other.
		const groupScores = new Map<string, number>();
		for (const s of scores) {
			const g = candidates.find((c) => c.id === s.id)?.group ?? s.id;
			groupScores.set(g, Math.max(groupScores.get(g) ?? 0, s.score));
		}
		const sortedGroups = [...groupScores.entries()].sort((a, b) => b[1] - a[1]);
		const decided =
			top &&
			top.score >= threshold &&
			(sortedGroups.length < 2 || sortedGroups[0][1] - sortedGroups[1][1] >= margin)
				? top.id
				: null;
		return {
			time,
			decided,
			decidedGroup: decided ? (candidates.find((c) => c.id === decided)?.group ?? null) : null,
			scores
		};
	}

	return {
		get candidates() {
			return candidates;
		},
		set candidates(next: ChordMatcherCandidate[]) {
			candidates = next;
		},
		push(frame) {
			pool.push(frame);
			const decision = score(pooled(frame.time), frame.time);
			listeners.forEach((fn) => fn(decision));
		},
		on(event, fn) {
			listeners.add(fn);
			return () => listeners.delete(fn);
		},
		reset() {
			pool = [];
		}
	};
}
