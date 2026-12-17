import { describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import type { ChordReport } from '../../src/lib/application/ports';
import { FIRST_READING_MS } from '../../src/lib/infrastructure/audio/chords/constants';
import { DEFAULT_VARIANT } from '../../src/lib/infrastructure/audio/chords/variants';
import { readWavFile, type TakeEvent } from './loadTake';
import { productionCandidates, wideCandidates } from './candidates';
import { OPENS_BEFORE_BEAT_S, replay } from './replay';
import {
	dCandidates,
	synthChordSignal
} from '../../src/lib/infrastructure/audio/chords/testing/synthChord';

/** The frozen fixtures live next to the production specs, one directory up. */
function fixture(name: string): string {
	return fileURLToPath(
		new URL(`../../src/lib/infrastructure/audio/chords/fixtures/${name}`, import.meta.url)
	);
}

/** The event a fixture's frozen index entry describes, at the time its wav puts the chord at. */
function eventOf(
	root: string,
	quality: 'major' | 'minor',
	rootString: string,
	frets: number[],
	midi: number[],
	timeSec = 0.4
): TakeEvent {
	return {
		index: 0,
		kind: 'chord',
		voicing: { chord: root, root, quality, rootString, frets, midi },
		note: null,
		previous: null,
		ringing: '',
		beat: 1,
		timeSec,
		ok: true
	};
}

/** The expectation the harness poses for one event: its production candidates, open on the beat. */
function expectationOf(event: TakeEvent) {
	return {
		opensAt: event.timeSec - OPENS_BEFORE_BEAT_S,
		expected: [event.voicing.frets.join(',')],
		candidates: productionCandidates(event, null),
		style: 'unknown' as const
	};
}

describe('the production judge replayed on frozen corpus fixtures', () => {
	it('decides the expected candidate on a final reading of the plaqué G fixture', () => {
		const wav = readWavFile(fixture('02-relier_G_plaque_di-4-3-3.wav'));
		const event = eventOf('G', 'major', 'E', [4, 3, 3], [59, 62, 67]);
		const expectation = expectationOf(event);
		expect(expectation.candidates.find((candidate) => candidate.kind === 'expected')?.id).toBe(
			'4,3,3'
		);
		const reports = replay(wav.samples, wav.sampleRate, [expectation], [DEFAULT_VARIANT]);
		const finals = reports.filter((report: ChordReport) => report.final);
		expect(finals.length).toBeGreaterThanOrEqual(1);
		const last = finals[finals.length - 1];
		expect(last.decided).toBe('4,3,3');
		// An expected decision is final at the first reading (200 ms): the verifier stops the
		// window as soon as it holds the expected candidate (NnlsChordVerifier.spec.ts).
		expect(last.windowMs).toBeGreaterThanOrEqual(FIRST_READING_MS);
	});

	it('reads the re-blessed plaqué D fixture as its frozen verdict: nothing decided', () => {
		// The author's T9 sign-off (DECISION.md): under the adopted per-frame@200 · (a) · 0.4/0.1
		// the plaqué D recording no longer reaches the bar — its frozen decision is null, and the
		// replay reads exactly that.
		const wav = readWavFile(fixture('01-relier_D_plaque_di-2-3-2.wav'));
		const event = eventOf('D', 'major', 'B', [2, 3, 2], [57, 62, 66]);
		const reports = replay(wav.samples, wav.sampleRate, [expectationOf(event)], [DEFAULT_VARIANT]);
		const finals = reports.filter((report: ChordReport) => report.final);
		expect(finals.length).toBeGreaterThanOrEqual(1);
		expect(finals.every((report) => report.decided === null)).toBe(true);
	});

	it('reads the re-blessed arpeggio fixture as its frozen verdict: nothing decided', () => {
		// The arpeggio's later attacks hold the whole chord, but under the adopted configuration
		// the reading never clears the 0.4/0.1 bar: the frozen decision (T9 sign-off) is null at
		// every final window, the readings the threshold sweep weighs.
		const wav = readWavFile(fixture('04-relier_A_arpege_di-2-2-0.wav'));
		const event = eventOf('A', 'major', 'G', [2, 2, 0], [57, 61, 64]);
		const reports = replay(wav.samples, wav.sampleRate, [expectationOf(event)], [DEFAULT_VARIANT]);
		const finals = reports.filter((report: ChordReport) => report.final);
		expect(finals.some((report) => report.windowMs >= 500)).toBe(true);
		expect(finals.every((report) => report.decided === null)).toBe(true);
	});
});

describe('the replay options reach the verifier', () => {
	/** A synthetic plaqué D, the same chord the frozen fixture holds, so no fixture is touched. */
	function syntheticD() {
		const samples = synthChordSignal([57, 62, 66], 48000, { durationS: 3.6, attackS: 1.0 });
		const expectation = {
			opensAt: 0.9,
			expected: ['2,3,2'] as readonly string[],
			candidates: dCandidates(),
			style: 'strummed' as const
		};
		return { samples, expectation };
	}

	it('plumbs firstReadingMs: the first reading comes at 200 ms instead of 250', () => {
		const { samples, expectation } = syntheticD();
		const reports = replay(samples, 48000, [expectation], [DEFAULT_VARIANT], {
			firstReadingMs: 150
		});
		// 150 ms cannot hold a pooled spectrum yet (a spectrum spans about 171 ms and settles
		// ATTACK_NOTICE_S after its end): the window reads at the next grid step, 200 ms.
		expect(reports[0]?.windowMs).toBe(200);
	});

	it('plumbs pooling: the median policy still decides the expected candidate', () => {
		const { samples, expectation } = syntheticD();
		const reports = replay(samples, 48000, [expectation], [DEFAULT_VARIANT], {
			pooling: 'median'
		});
		const finals = reports.filter((report: ChordReport) => report.final);
		expect(finals.length).toBeGreaterThanOrEqual(1);
		expect(finals[finals.length - 1].decided).toBe('2,3,2');
	});
});

describe('the candidate universes', () => {
	it('offers the previous chord only in the wide universe, never in production', () => {
		const event = eventOf('D', 'major', 'B', [2, 3, 2], [57, 62, 66]);
		// A G chord (4-3-3) still ringing when the D is struck, as a relier round has.
		const previous = eventOf('G', 'major', 'E', [4, 3, 3], [59, 62, 67]);

		const production = productionCandidates(event, previous.voicing);
		expect(production.map((candidate) => candidate.kind)).toEqual(
			expect.arrayContaining(['expected', 'other-inversion'])
		);
		expect(production.map((candidate) => candidate.id)).not.toContain('4,3,3');
		expect(production.map((candidate) => candidate.kind)).not.toContain('previous');

		const wide = wideCandidates(event, previous.voicing);
		const previousIds = wide
			.filter((candidate) => candidate.kind === 'previous')
			.map((candidate) => candidate.id);
		expect(previousIds).toContain('4,3,3');
		// The wide universe holds the production one and adds the spike's neighbours.
		expect(wide.filter((candidate) => candidate.kind === 'other').length).toBeGreaterThan(0);
		for (const candidate of production) {
			expect(wide.some((wideOne) => wideOne.id === candidate.id)).toBe(true);
		}
	});
});
