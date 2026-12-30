import type {
	AttackDetectorPort,
	ChordExpectation,
	ChordReport,
	ChordVerifierPort,
	ChordVariantReport,
	DiagnosticSink
} from '$lib/application/ports';
import type { ChordDecision, ChordMatcherParams, PresenceEvent, NoteTracker } from 'soneme';
import { detectionEngine, sonemeEngine, type DetectionEngine } from '../detectionEngine';
import type { AudioFrame, FrameSource } from '../input/WebAudioInput';
import {
	ARPEGGIO_NOTES_SPAN_MS,
	ARPEGGIO_SPAN_MS,
	ATTACK_NOTICE_S,
	FIRST_READING_MS,
	JUDGE_EVERY_MS,
	LAST_READING_MS,
	NOTHING_FINAL_MS,
	STABLE_READINGS,
	STRUM_STRENGTH
} from './constants';

// The local matcher pools by delivery block. Soneme timestamps exact FFT ends.
// Keep the original clock at this boundary, including multiple hops per block.
const PRESENCE_HOP_MS = 21;

/** One attack being listened to: when its next reading is due, and its readings so far. */
interface OpenWindow {
	attack: number;
	/** Length of the next reading due, ms. */
	nextMs: number;
	/** The last reading's decision; undefined before the first one. */
	decided: string | null | undefined;
	/** How many readings in a row decided it. */
	sameCount: number;
}

/** Pitch-class signature of a candidate's notes: voicings of one chord share it. */
function pcGroup(midis: readonly number[]): string {
	return [...new Set(midis.map((m) => m % 12))].sort((a, b) => a - b).join(',');
}

/**
 * Chord verification on the standalone detect lib: the input's frames feed a note tracker whose
 * presence frames feed a chord matcher; attacks open windows read on the same grid as
 * {@link NnlsChordVerifier} (first reading at FIRST_READING_MS, every JUDGE_EVERY_MS until
 * LAST_READING_MS), each reading reporting the matcher's current decision. Same report contract,
 * so the session core does not care which verifier answers.
 */
export class PresenceChordVerifier implements ChordVerifierPort {
	private readonly engine: DetectionEngine;
	private readonly baseMatcherParams: ChordMatcherParams;
	private readonly diagnostics: DiagnosticSink | undefined;
	private matcher;
	private tracker: NoteTracker | null = null;
	private rate = 0;
	private readonly pending: PresenceEvent[] = [];
	private readonly listeners = new Set<(report: ChordReport) => void>();
	private expectation: ChordExpectation | null = null;
	private windows: OpenWindow[] = [];
	private lastFrameEnd = 0;
	/** The matcher's latest decision. */
	private lastDecision: ChordDecision | null = null;

	constructor(
		private readonly input: FrameSource,
		attacks: Pick<AttackDetectorPort, 'onAttack'>,
		options: {
			engine?: DetectionEngine;
			matcher?: ChordMatcherParams;
			diagnostics?: DiagnosticSink;
		} = {}
	) {
		this.engine = options.engine ?? detectionEngine;
		this.diagnostics = options.diagnostics;
		this.baseMatcherParams = options.matcher ?? {};
		this.matcher = this.newMatcher();
		input.onFrame((frame) => this.onFrame(frame));
		attacks.onAttack(({ time, strength }) => this.onAttack(time, strength));
	}

	/** A matcher with the base params; the decision listener is re-attached by expect(). */
	private newMatcher(params: ChordMatcherParams = this.baseMatcherParams) {
		const matcher = this.engine.createChordMatcher(params);
		matcher.on('decision', (d) => {
			this.lastDecision = d;
		});
		return matcher;
	}

	expect(expectation: ChordExpectation | null): void {
		this.flushWindows();
		this.expectation = expectation;
		if (this.diagnostics?.enabled) {
			this.diagnostics.event('chord.expectation', this.lastFrameEnd, expectation);
		}

		// A new round pools from its first attack, not from the previous chord's ringing tail.
		this.matcher.reset();
		// Per-round detection settings (the exercise's `detection` field) override the defaults.
		this.matcher = this.newMatcher({
			...this.baseMatcherParams,
			...(expectation?.detection ?? {})
		});
		this.matcher.candidates =
			expectation?.candidates.map((c) => ({
				id: c.id,
				midis: c.notes.map((n) => n.midi),
				group: pcGroup(c.notes.map((n) => n.midi))
			})) ?? [];
	}

	onReport(callback: (report: ChordReport) => void): () => void {
		this.listeners.add(callback);
		return () => this.listeners.delete(callback);
	}

	private onFrame({ samples, frameTime }: AudioFrame): void {
		if (this.rate !== this.input.sampleRate) {
			this.rate = this.input.sampleRate;
			this.tracker = this.engine.createNoteTracker({
				sampleRate: this.rate,
				presence: true,
				hopMs: PRESENCE_HOP_MS
			});
			this.tracker.on('presence', (frame) => {
				if (this.engine.createNoteTracker === sonemeEngine.createNoteTracker)
					this.pending.push(frame);
				else this.matcher.push(frame);
			});
		}
		const end = frameTime + samples.length / this.rate;
		this.tracker?.push(samples, frameTime);
		if (this.pending.length) {
			const hop = Math.max(1, Math.round((PRESENCE_HOP_MS / 1000) * this.rate)) / this.rate;
			this.pending.forEach((frame, i) =>
				this.matcher.push({ ...frame, time: end - (this.pending.length - 1 - i) * hop })
			);
			this.pending.length = 0;
		}
		this.lastFrameEnd = end;
		if (!this.expectation) return;

		// Every attack up to here has been told: what was heard before belongs to the windows open.
		const known = end - ATTACK_NOTICE_S;
		const done = new Set<OpenWindow>();
		for (const w of this.windows) {
			while (!done.has(w) && known >= w.attack + w.nextMs / 1000) {
				const windowMs = w.nextMs;
				const next = (Math.floor(windowMs / JUDGE_EVERY_MS) + 1) * JUDGE_EVERY_MS;
				w.nextMs = Math.min(next, LAST_READING_MS);
				if (this.report(w, windowMs, windowMs >= LAST_READING_MS)) done.add(w);
			}
		}
		this.windows = this.windows.filter((w) => !done.has(w));
	}

	private onAttack(attack: number, strength: number): void {
		if (!this.expectation || attack < this.expectation.opensAt) return;
		this.closeBefore(attack, strength);
		// The new window pools presence from its own attack only: the previous chord's ringing
		// tail must not leak into its first readings (it read as the wrong chord, played early).
		this.matcher.reset();
		this.windows.push({ attack, nextMs: FIRST_READING_MS, decided: undefined, sameCount: 0 });
	}

	private closeBefore(attack: number, strength: number): void {
		const spanMs = strength >= STRUM_STRENGTH ? ARPEGGIO_SPAN_MS : ARPEGGIO_NOTES_SPAN_MS;
		this.windows = this.windows.filter((w) => {
			if ((attack - w.attack) * 1000 <= spanMs) return true;
			this.report(w, Math.round((attack - w.attack) * 1000), true);
			return false;
		});
	}

	private flushWindows(): void {
		for (const w of this.windows) {
			this.report(w, Math.round((this.lastFrameEnd - w.attack) * 1000), true);
		}
		this.windows = [];
	}

	private report(w: OpenWindow, windowMs: number, last: boolean): boolean {
		const expectation = this.expectation;
		if (!expectation) return false;
		const decided = this.lastDecision?.decided ?? null;
		w.sameCount = decided !== null && decided === w.decided ? w.sameCount + 1 : 1;
		w.decided = decided;
		const final =
			last ||
			(decided !== null && expectation.expected.includes(decided)) ||
			(decided !== null && w.sameCount >= STABLE_READINGS) ||
			(decided === null && windowMs >= NOTHING_FINAL_MS);
		const scores: Record<string, number> = {};
		for (const s of this.lastDecision?.scores ?? []) scores[s.id] = s.score;
		const variant: ChordVariantReport = { id: 'presence', decided, scores };
		const report: ChordReport = { time: w.attack, windowMs, decided, final, variants: [variant] };
		this.diagnostics?.event('chord.report', report.time, report);
		this.listeners.forEach((listener) => listener(report));
		return final;
	}
}
