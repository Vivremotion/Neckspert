import { createDefinitionsService } from '$lib/application/definitions/service';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CATALOG_FILES } from '$lib/composition/catalogFiles';
import { loadDefinitions } from '$lib/composition/definitions';
import type { AppServices } from '$lib/application/app';
import type { BackupPort, CalibrationOutcome, CalibrationPort } from '$lib/application/ports';
import { SET_PRESENTERS, VIEW_PRESENTERS } from '$lib/application/sets';
import { createAppServices } from '$lib/application/services/createAppServices';
import type { PlaySessionController } from '$lib/application/session/contract';
import { attackSensor, chordSensor, noteSensor, tapSensor } from '$lib/application/session/sensors';
import { SessionMemory } from '$lib/application/session/sessionMemory';
import type { SessionDeps } from '$lib/application/session/SessionDeps';
import { phraseReportOf, type PhraseAttack } from '$lib/domain/time/modes/phraseVerdict';
import type { Attempt, BackupFile, PhrasePassageDetail } from '$lib/domain/types';
import {
	FakeAttackDetector,
	FakeChordVerifier,
	FakeClock,
	FakeDiagnostics,
	FakeNoteDetector,
	FakeSoundScheduler,
	FakeTakeBuffer,
	InMemoryAttemptRepository,
	InMemoryCardStateRepository,
	InMemoryLevelStateRepository,
	InMemorySessionRepository,
	InMemorySettingsRepository,
	FakeLoadMark,
	InMemoryDefinitionFileRepository
} from '$lib/testing/fakes';
import { PHRASE_EXERCISE_ID, PHRASE_GRID_ID, phraseFile } from '$lib/testing/phraseDefinition';
import { GRID_PHRASE_ID } from '$lib/testing/catalogIds';
import { gridById, gridChanges } from '$lib/domain/grid';

/**
 * Task 10 of docs/superpowers/plans/2026-12-31-phrases-en-seance.md: a phrase session played
 * from an imported file unknown to the catalog, through the real service (`createAppServices`,
 * `startExercise(id, { level })`), the real registries and the fake note detector.
 *
 * The reference trace is independent of the compiled plan: the counted bar's clicks, then the
 * grid's first beat; at 100 bpm the Dm7 → G7 change falls exactly one beat (0.6 s) after it.
 * Every emission carries the known non-zero latency, removed once at the sensor's entry.
 */

class FakeBackup implements BackupPort {
	async exportAll(): Promise<BackupFile> {
		throw new Error('not used');
	}
	async importAll(): Promise<void> {}
}

class FakeCalibration implements CalibrationPort {
	async run(): Promise<CalibrationOutcome> {
		return { ok: false, reason: 'cancelled' };
	}
	async runOnClick(): Promise<CalibrationOutcome> {
		return { ok: false, reason: 'cancelled' };
	}
	cancel(): void {}
}

/** The stores a session writes to, shared with a reopened service for the summary reread. */
interface SharedRepos {
	attempts: InMemoryAttemptRepository;
	cards: InMemoryCardStateRepository;
	sessions: InMemorySessionRepository;
	settings: InMemorySettingsRepository;
	levels: InMemoryLevelStateRepository;
	files: InMemoryDefinitionFileRepository;
}

function harness(shared?: SharedRepos): {
	services: AppServices;
	deps: SessionDeps & { clock: FakeClock; detector: FakeNoteDetector; sounds: FakeSoundScheduler };
	repos: SharedRepos;
} {
	let id = 0;
	const clock = new FakeClock();
	const detector = new FakeNoteDetector();
	const chords = new FakeChordVerifier();
	const attacks = new FakeAttackDetector();
	const repos: SharedRepos = shared ?? {
		attempts: new InMemoryAttemptRepository(),
		cards: new InMemoryCardStateRepository(),
		sessions: new InMemorySessionRepository(),
		settings: new InMemorySettingsRepository(),
		levels: new InMemoryLevelStateRepository(),
		files: new InMemoryDefinitionFileRepository()
	};
	const deps: SessionDeps & {
		clock: FakeClock;
		detector: FakeNoteDetector;
		sounds: FakeSoundScheduler;
	} = {
		clock,
		detector,
		attempts: repos.attempts,
		cards: repos.cards,
		sessions: repos.sessions,
		settings: repos.settings,
		now: () => clock.toEpochMs(clock.now()),
		random: () => 0,
		newId: () => `phrase-${++id}`,
		presenters: SET_PRESENTERS,
		views: VIEW_PRESENTERS,
		sensors: {
			note: noteSensor(detector),
			tap: tapSensor(),
			chord: chordSensor(chords),
			attack: attackSensor(attacks)
		},
		sounds: new FakeSoundScheduler(clock),
		takes: new FakeTakeBuffer(),
		memory: new SessionMemory(),
		levels: repos.levels
	};
	const services = createAppServices({
		...deps,
		backup: new FakeBackup(),
		definitions: createDefinitionsService({
			files: repos.files,
			mark: new FakeLoadMark(),
			now: deps.now,
			load: (imported) => loadDefinitions({ catalog: CATALOG_FILES, imported })
		}),
		calibration: new FakeCalibration(),
		diagnostics: new FakeDiagnostics()
	});
	return { services, deps, repos };
}

/** Moves the clock by steps (10 ms), the transport's wake-ups run, until `done` or the steps run out. */
async function runOnTransport(
	deps: { clock: FakeClock; sounds: FakeSoundScheduler },
	done: () => boolean,
	stepS = 0.01,
	steps = 5000
) {
	for (let step = 0; step < steps && !done(); step++) {
		deps.clock.advance(stepS);
		deps.sounds.flush();
		await Promise.resolve();
	}
	expect(done(), 'transport did not reach expected state').toBe(true);
}

async function drain(): Promise<void> {
	for (let i = 0; i < 50; i++) await Promise.resolve();
	await new Promise((resolve) => setTimeout(resolve, 0));
}

const B_MIDI = 71; // Si
const F_MIDI = 65; // Fa
const LATENCY_MS = 25;
const BEAT_S = 60 / 100; // 0.6 s at 100 bpm

const frequencyOf = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

interface PhraseSession {
	services: AppServices;
	deps: SessionDeps & { clock: FakeClock; detector: FakeNoteDetector; sounds: FakeSoundScheduler };
	repos: SharedRepos;
	controller: PlaySessionController;
	/** The grid's first beat, after the counted bar. */
	firstBeatS: number;
	/** The Dm7 → G7 change, one beat after the first beat. */
	changeS: number;
	/** The end of the grid, four beats after the first beat. */
	endS: number;
}

/**
 * Imports the definition file, finds the exercise in the Library and starts it at `level`
 * (1-based), with the known note latency. Returns the reference trace read on the transport's
 * own clicks, independent of the compiled plan.
 */
async function startPhraseSession(level: number, fileText = phraseFile()): Promise<PhraseSession> {
	const { services, deps, repos } = harness();
	await services.definitions.ready();
	const result = await services.definitions.import([{ name: 'phrases.json', text: fileText }]);
	expect(result.refused).toEqual([]);
	expect(services.definitions.refusals()).toEqual([]);
	const entry = (await services.library()).find((e) => e.exerciseId === PHRASE_EXERCISE_ID);
	expect(entry).toBeDefined();
	await deps.settings.update({ latency: { note: { ms: LATENCY_MS, provenance: 'system' } } });
	const controller: PlaySessionController = await services.startExercise(entry!.exerciseId, {
		level
	});
	await controller.ready?.();
	await controller.start();

	// Wait for the first round to open (the whole passage is one round in phrase mode).
	await runOnTransport(deps, () => controller.view.status === 'awaiting');

	// The first beat of the transport after the count-in: the grid starts there. The Dm7 → G7
	// change falls one beat later (Dm7 on beat 1, G7 on beat 2 of the grid), 0.6 s at 100 bpm.
	const clicks = deps.sounds
		.emitted()
		.filter(({ sound }) => sound === 'click-accent' || sound === 'click');
	expect(clicks.slice(0, 5).map((c) => c.sound)).toEqual([
		'click-accent',
		'click',
		'click',
		'click',
		'click-accent'
	]);
	const firstBeatS = clicks[4].time;
	expect(firstBeatS - clicks[0].time).toBeCloseTo(4 * BEAT_S, 8);
	return {
		services,
		deps,
		repos,
		controller,
		firstBeatS,
		changeS: firstBeatS + BEAT_S,
		endS: firstBeatS + 4 * BEAT_S
	};
}

/** Emits a note whose corrected instant is `correctedS`; the raw time carries the latency. */
async function emitAt(session: PhraseSession, correctedS: number, midi: number): Promise<void> {
	const rawS = correctedS + LATENCY_MS / 1000;
	await runOnTransport(session.deps, () => session.deps.clock.now() >= rawS, 0.001, 10000);
	session.deps.detector.emitNote({
		time: rawS,
		midi,
		frequencyHz: frequencyOf(midi),
		clarity: 0.9
	});
}

/** Lets the round close and the attempt settle, then quits. */
async function settle(session: PhraseSession): Promise<void> {
	await runOnTransport(
		session.deps,
		() => session.deps.clock.now() >= session.endS + 0.3,
		0.01,
		5000
	);
	session.controller.quit();
	await drain();
}

/** The single stored attempt of the session and its phrase report. */
async function readAttempt(
	session: PhraseSession
): Promise<{ attempt: Attempt; report: NonNullable<ReturnType<typeof phraseReportOf>> }> {
	const attempts = await session.deps.attempts.listBySession(session.controller.sessionId);
	expect(attempts).toHaveLength(1);
	const report = phraseReportOf(attempts[0].verdict);
	expect(report).not.toBeNull();
	return { attempt: attempts[0], report: report! };
}

/** Plays one note at `offsetMs` from the change and returns its report attack. */
async function playNoteAt(
	offsetMs: number,
	level: number,
	midi: number,
	fileText = phraseFile()
): Promise<{ session: PhraseSession; attempt: Attempt; attack: PhraseAttack }> {
	const session = await startPhraseSession(level, fileText);
	await emitAt(session, session.changeS + offsetMs / 1000, midi);
	await settle(session);
	const { attempt, report } = await readAttempt(session);
	expect(report.attacks).toHaveLength(1);
	return { session, attempt, attack: report.attacks[0] };
}

describe('a phrase session from an imported file (task 10)', () => {
	afterEach(() => {
		loadDefinitions({ catalog: CATALOG_FILES });
	});

	it('leaves two silent bars and a counted bar before the next passage', async () => {
		const file = JSON.parse(phraseFile());
		file.exercises[0].passages.restBars = 2;
		const s = await startPhraseSession(1, JSON.stringify(file));
		const bar = 4 * BEAT_S;
		const second = s.endS + 3 * bar;
		await runOnTransport(s.deps, () => s.deps.clock.now() >= second + bar + 0.3);
		const clicks = s.deps.sounds
			.emitted()
			.filter((c) => c.time >= s.endS - 1e-6 && c.time < second - 1e-6);
		s.controller.quit();
		await drain();
		expect(clicks.map((c) => c.sound)).toEqual(['click-accent', 'click', 'click', 'click']);
		expect(clicks[0].time).toBeCloseTo(second - bar, 7);
		const attempts = await s.deps.attempts.listBySession(s.controller.sessionId);
		expect(attempts).toHaveLength(2);
		expect(attempts[1].plan).toMatchObject({ startAudioS: expect.closeTo(second, 6) });
	});
	it('Si 71 around the change: the boundary matrix at both tolerances', async () => {
		// −31 ms: outside both windows, judged in the heard Dm7 range, foreign, unplaced.
		for (const level of [1, 2]) {
			const { attempt, attack } = await playNoteAt(-31, level, B_MIDI);
			expect(attack.expectation).toBe(0);
			expect(attack.readable).toBe(true);
			expect(attack.judged?.correct).toBe(false);
			expect(attack.judged?.answer).toEqual({ midi: B_MIDI });
			expect(attack.placement).toBe('outside');
			expect(attack.offsetMs).toBeNull();
			expect(attempt.success).toBeNull();
			expect(attempt.correct).toBeNull();
		}

		// −30 ms: inside level 1's window (placed on G7, admitted), outside level 2's (heard Dm7).
		const at30Level1 = await playNoteAt(-30, 1, B_MIDI);
		expect(at30Level1.attack.expectation).toBe(1);
		expect(at30Level1.attack.readable).toBe(true);
		expect(at30Level1.attack.judged?.correct).toBe(true);
		expect(at30Level1.attack.judged?.answer).toEqual({ midi: B_MIDI });
		expect(at30Level1.attack.placement).toBe('inside');
		expect(at30Level1.attack.offsetMs).toBeCloseTo(-30, 0);
		expect(at30Level1.attempt.success).toBeNull();
		expect(at30Level1.attempt.correct).toBeNull();

		const at30Level2 = await playNoteAt(-30, 2, B_MIDI);
		expect(at30Level2.attack.expectation).toBe(0);
		expect(at30Level2.attack.readable).toBe(true);
		expect(at30Level2.attack.judged?.correct).toBe(false);
		expect(at30Level2.attack.judged?.answer).toEqual({ midi: B_MIDI });
		expect(at30Level2.attack.placement).toBe('outside');
		expect(at30Level2.attack.offsetMs).toBeNull();
		expect(at30Level2.attempt.success).toBeNull();
		expect(at30Level2.attempt.correct).toBeNull();

		// −20 ms: inside both windows, placed on G7 and admitted.
		for (const level of [1, 2]) {
			const { attack } = await playNoteAt(-20, level, B_MIDI);
			expect(attack.expectation).toBe(1);
			expect(attack.judged?.correct).toBe(true);
			expect(attack.placement).toBe('inside');
			expect(attack.offsetMs).toBeCloseTo(-20, 0);
		}

		// +20 ms: inside both windows, placed on G7 and admitted.
		for (const level of [1, 2]) {
			const { attack } = await playNoteAt(20, level, B_MIDI);
			expect(attack.expectation).toBe(1);
			expect(attack.judged?.correct).toBe(true);
			expect(attack.placement).toBe('inside');
			expect(attack.offsetMs).toBeCloseTo(20, 0);
		}

		// +30 ms: inside level 1's window; outside level 2's, but judged in the heard G7 range.
		const plus30Level1 = await playNoteAt(30, 1, B_MIDI);
		expect(plus30Level1.attack.expectation).toBe(1);
		expect(plus30Level1.attack.judged?.correct).toBe(true);
		expect(plus30Level1.attack.placement).toBe('inside');
		expect(plus30Level1.attack.offsetMs).toBeCloseTo(30, 0);

		const plus30Level2 = await playNoteAt(30, 2, B_MIDI);
		expect(plus30Level2.attack.expectation).toBe(1);
		expect(plus30Level2.attack.judged?.correct).toBe(true);
		expect(plus30Level2.attack.placement).toBe('outside');
		expect(plus30Level2.attack.offsetMs).toBeNull();
	});

	it('a note held from the Dm7 beat across the change is one attack, placed once on Dm7', async () => {
		for (const level of [1, 2]) {
			const session = await startPhraseSession(level);
			// Si just after the first beat (a beat before the change), held over G7: one onset,
			// re-read once at the same instant; the sustain creates no second note.
			await emitAt(session, session.firstBeatS + 0.005, B_MIDI);
			session.deps.detector.emitNote({
				time: session.firstBeatS + 0.005 + LATENCY_MS / 1000,
				midi: B_MIDI,
				frequencyHz: frequencyOf(B_MIDI),
				clarity: 0.9
			});
			await settle(session);
			const { attempt, report } = await readAttempt(session);
			expect(report.attacks).toHaveLength(1);
			const attack = report.attacks[0];
			expect(attack.expectation).toBe(0);
			expect(attack.judged?.correct).toBe(false);
			expect(attack.placement).toBe('inside');
			expect(attack.offsetMs).toBeCloseTo(5, 0);
			expect(attempt.success).toBeNull();
			expect(attempt.correct).toBeNull();
		}
	});

	it('Fa 65 at −30 ms inverts only the pitch decision, not the placement', async () => {
		// Placed on G7 as Si was, but F is foreign to G7's triad (G B D).
		const level1 = await playNoteAt(-30, 1, F_MIDI);
		expect(level1.attack.expectation).toBe(1);
		expect(level1.attack.judged?.correct).toBe(false);
		expect(level1.attack.judged?.answer).toEqual({ midi: F_MIDI });
		expect(level1.attack.placement).toBe('inside');
		expect(level1.attack.offsetMs).toBeCloseTo(-30, 0);

		// Left in the heard Dm7 range as Si was, where F is admitted (D F A).
		const level2 = await playNoteAt(-30, 2, F_MIDI);
		expect(level2.attack.expectation).toBe(0);
		expect(level2.attack.judged?.correct).toBe(true);
		expect(level2.attack.judged?.answer).toEqual({ midi: F_MIDI });
		expect(level2.attack.placement).toBe('outside');
		expect(level2.attack.offsetMs).toBeNull();
	});

	it('without divisions the same Si belongs to the heard Dm7 range, placement unknown', async () => {
		const { attempt, attack } = await playNoteAt(-30, 1, B_MIDI, phraseFile({ divisions: null }));
		expect(attack.expectation).toBe(0);
		expect(attack.readable).toBe(true);
		expect(attack.judged?.correct).toBe(false);
		expect(attack.placement).toBeNull();
		expect(attack.offsetMs).toBeNull();
		expect(attempt.success).toBeNull();
		expect(attempt.correct).toBeNull();
	});

	it('another material moves no instant and no rank, only the pitch decisions', async () => {
		const triadLevel1 = await playNoteAt(-30, 1, B_MIDI);
		const triadLevel2 = await playNoteAt(-30, 2, B_MIDI);
		// The Dm7 range admits B alone, the G7 range D alone.
		const material = phraseFile({ material: [['B'], ['D']] });
		const materialLevel1 = await playNoteAt(-30, 1, B_MIDI, material);
		const materialLevel2 = await playNoteAt(-30, 2, B_MIDI, material);

		// Same instants relative to the grid and same ranks.
		expect(materialLevel1.attack.time - materialLevel1.session.changeS).toBeCloseTo(
			triadLevel1.attack.time - triadLevel1.session.changeS,
			6
		);
		expect(materialLevel2.attack.time - materialLevel2.session.changeS).toBeCloseTo(
			triadLevel2.attack.time - triadLevel2.session.changeS,
			6
		);
		expect(materialLevel1.attack.expectation).toBe(triadLevel1.attack.expectation);
		expect(materialLevel2.attack.expectation).toBe(triadLevel2.attack.expectation);
		expect(materialLevel1.attack.placement).toBe(triadLevel1.attack.placement);
		expect(materialLevel2.attack.placement).toBe(triadLevel2.attack.placement);

		// Only the pitch decisions invert.
		expect(triadLevel1.attack.judged?.correct).toBe(true);
		expect(materialLevel1.attack.judged?.correct).toBe(false);
		expect(triadLevel2.attack.judged?.correct).toBe(false);
		expect(materialLevel2.attack.judged?.correct).toBe(true);
	});

	it('a silence on one chord, then on the whole grid, decides nothing', async () => {
		// Silence on Dm7: one Si on the change, nothing before it.
		const session = await startPhraseSession(1);
		await emitAt(session, session.changeS, B_MIDI);
		await settle(session);
		const { attempt, report } = await readAttempt(session);
		expect(report.attacks).toHaveLength(1);
		expect(report.attacks[0].expectation).toBe(1);
		expect(report.attacks[0].judged?.correct).toBe(true);
		expect(attempt.success).toBeNull();
		expect(attempt.correct).toBeNull();

		const summary = await session.services.sessionSummary(session.controller.sessionId);
		const line = summary.exercises.find((e) => e.exerciseId === PHRASE_EXERCISE_ID);
		expect(line?.phrase).toEqual({ attacks: 1, readable: 1, admitted: 1, placed: 1 });
		expect(line?.graded).toBe(0);
		expect(line?.passed).toBe(0);

		// Silence over the whole grid: no attack at all, and still no graded outcome.
		const silent = await startPhraseSession(1);
		await settle(silent);
		const silentRead = await readAttempt(silent);
		expect(silentRead.report.attacks).toEqual([]);
		expect(silentRead.attempt.success).toBeNull();
		expect(silentRead.attempt.correct).toBeNull();

		const silentSummary = await silent.services.sessionSummary(silent.controller.sessionId);
		const silentLine = silentSummary.exercises.find((e) => e.exerciseId === PHRASE_EXERCISE_ID);
		expect(silentLine?.phrase).toEqual({ attacks: 0, readable: 0, admitted: 0, placed: 0 });
		expect(silentLine?.graded).toBe(0);
		expect(silentLine?.passed).toBe(0);
	});

	it('syncopated attacks off every division are judged in their heard range, unplaced', async () => {
		const session = await startPhraseSession(1);
		// 0.25 s after a beat stands between the 1/3 (0.2 s) and 1/2 (0.3 s) divisions: 50 ms
		// from the nearest slot, beyond the 30 ms window.
		await emitAt(session, session.firstBeatS + 0.25, B_MIDI);
		await emitAt(session, session.changeS + 0.25, B_MIDI);
		await settle(session);
		const { report } = await readAttempt(session);
		expect(report.attacks).toHaveLength(2);
		const [dm7, g7] = report.attacks;
		expect(dm7.expectation).toBe(0);
		expect(dm7.judged?.correct).toBe(false);
		expect(dm7.placement).toBe('outside');
		expect(dm7.offsetMs).toBeNull();
		expect(g7.expectation).toBe(1);
		expect(g7.judged?.correct).toBe(true);
		expect(g7.placement).toBe('outside');
		expect(g7.offsetMs).toBeNull();
	});

	it('an unreadable reading keeps its instant for the placement; a delayed report judges the same', async () => {
		// Unreadable at −30 ms, level 1: the onset is placed on G7, the content unknown.
		const session = await startPhraseSession(1);
		const rawS = session.changeS - 0.03 + LATENCY_MS / 1000;
		await runOnTransport(session.deps, () => session.deps.clock.now() >= rawS, 0.001, 10000);
		session.deps.detector.emitRejection({
			time: rawS,
			reason: 'unclear',
			attack: { frequencyHz: 0, clarity: 0 },
			sustain: { frequencyHz: 0, clarity: 0 }
		});
		await settle(session);
		const { report } = await readAttempt(session);
		expect(report.attacks).toHaveLength(1);
		const attack = report.attacks[0];
		expect(attack.readable).toBe(false);
		expect(attack.judged).toBeNull();
		expect(attack.expectation).toBe(1);
		expect(attack.placement).toBe('inside');
		expect(attack.offsetMs).toBeCloseTo(-30, 0);

		// The same Si reported late, once the change has passed, judges exactly as on time.
		const late = await startPhraseSession(1);
		const lateRawS = late.changeS - 0.03 + LATENCY_MS / 1000;
		await runOnTransport(late.deps, () => late.deps.clock.now() >= late.changeS + 0.3, 0.01, 5000);
		late.deps.detector.emitNote({
			time: lateRawS,
			midi: B_MIDI,
			frequencyHz: frequencyOf(B_MIDI),
			clarity: 0.9
		});
		await settle(late);
		const lateRead = await readAttempt(late);
		expect(lateRead.report.attacks).toHaveLength(1);
		expect(lateRead.report.attacks[0].expectation).toBe(1);
		expect(lateRead.report.attacks[0].judged?.correct).toBe(true);
		expect(lateRead.report.attacks[0].placement).toBe('inside');
		expect(lateRead.report.attacks[0].offsetMs).toBeCloseTo(-30, 0);
	});

	it('accepts a delayed final reading after the bar but excludes an onset exactly at its end', async () => {
		const s = await startPhraseSession(1);
		await runOnTransport(s.deps, () => s.deps.clock.now() >= s.endS + 0.04, 0.001, 9000);
		for (const offset of [-0.05, 0])
			s.deps.detector.emitNote({
				time: s.endS + offset + LATENCY_MS / 1000,
				midi: B_MIDI,
				frequencyHz: frequencyOf(B_MIDI),
				clarity: 0.9
			});
		await settle(s);
		const { report } = await readAttempt(s);
		expect(report.attacks).toHaveLength(1);
		expect(report.attacks[0].time).toBeCloseTo(s.endS - 0.05, 7);
		expect(report.attacks[0].judged?.correct).toBe(true);
	});
	it('a repeated degree counts each attack once, moves no level and creates no card; the summary survives reopening', async () => {
		const session = await startPhraseSession(2);
		const levelPuts = vi.spyOn(session.deps.levels, 'put');
		const cardPuts = vi.spyOn(session.deps.cards, 'put');

		// Si repeated on the three beats of the G7 range, the first one re-read at the same instant.
		await emitAt(session, session.changeS, B_MIDI);
		session.deps.detector.emitNote({
			time: session.changeS + LATENCY_MS / 1000,
			midi: B_MIDI,
			frequencyHz: frequencyOf(B_MIDI),
			clarity: 0.9
		});
		await emitAt(session, session.changeS + BEAT_S, B_MIDI);
		await emitAt(session, session.changeS + 2 * BEAT_S, B_MIDI);

		await runOnTransport(
			session.deps,
			() => session.deps.clock.now() >= session.endS + 0.3,
			0.01,
			5000
		);
		// No level moved, nothing announced, through three admitted attacks at level 2.
		expect(session.controller.view.announcement ?? null).toBeNull();
		session.controller.quit();
		await drain();

		const { attempt, report } = await readAttempt(session);
		expect(report.attacks).toHaveLength(3);
		for (const attack of report.attacks) {
			expect(attack.expectation).toBe(1);
			expect(attack.judged?.correct).toBe(true);
			expect(attack.placement).toBe('inside');
			expect(attack.offsetMs).toBeCloseTo(0, 0);
		}
		expect(attempt.success).toBeNull();
		expect(attempt.correct).toBeNull();

		// The manual level is neither moved nor written, and no card is created.
		expect(levelPuts).not.toHaveBeenCalled();
		expect(cardPuts).not.toHaveBeenCalled();
		expect(await session.deps.levels.all()).toEqual([]);
		expect(await session.deps.cards.all()).toEqual([]);

		// The summary read back, then after reopening the services on the same stores.
		const summary = await session.services.sessionSummary(session.controller.sessionId);
		const line = summary.exercises.find((e) => e.exerciseId === PHRASE_EXERCISE_ID);
		expect(line?.phrase).toEqual({ attacks: 3, readable: 3, admitted: 3, placed: 3 });
		expect(line?.rounds).toBe(1);
		expect(line?.graded).toBe(0);
		expect(line?.passed).toBe(0);

		const reopened = harness(session.repos);
		await reopened.services.definitions.ready();
		const reopenedSummary = await reopened.services.sessionSummary(session.controller.sessionId);
		const reopenedLine = reopenedSummary.exercises.find((e) => e.exerciseId === PHRASE_EXERCISE_ID);
		expect(reopenedLine?.phrase).toEqual({ attacks: 3, readable: 3, admitted: 3, placed: 3 });
		expect(reopenedLine?.graded).toBe(0);
		expect(reopenedLine?.passed).toBe(0);
	});
});

describe('the chart of a continuous passage (lot 4, section 2)', () => {
	afterEach(() => {
		loadDefinitions({ catalog: CATALOG_FILES });
	});

	interface StageModel {
		rounds: { at: number; length: number; label: string }[];
		index: number;
		anchorBeat: number | null;
		ranges?: { fromBeat: number; untilBeat: number }[];
	}

	function stageOf(controller: PlaySessionController): { view: string; model: StageModel } | null {
		return controller.view.stage as { view: string; model: StageModel } | null;
	}

	it('draws the grid from the count-in, follows the beat, and reads two passages to the stop', async () => {
		const session = await startPhraseSession(2);
		const { controller, deps } = session;

		// The round open: the chart view, the line of the grid, and the member ranges the
		// transport gives (Dm7 from the first beat, G7 one beat later at 100 bpm).
		const opened = stageOf(controller);
		expect(opened?.view).toBe('grid-scroll');
		const first = opened!.model;
		expect(first.rounds.map((round) => round.label)).toEqual(['Dm7', 'G7']);
		expect(first.index).toBe(0);
		expect(first.ranges).toHaveLength(2);
		expect(first.ranges![0].fromBeat).toBeCloseTo(first.anchorBeat!, 6);
		expect(first.ranges![1].fromBeat - first.ranges![0].fromBeat).toBeCloseTo(1, 6);
		expect(first.ranges![1].untilBeat - first.ranges![1].fromBeat).toBeCloseTo(3, 6);

		// A Si on the change, then the passage settles.
		await emitAt(session, session.changeS, B_MIDI);
		await runOnTransport(deps, () => deps.clock.now() >= session.endS + 0.3, 0.01, 5000);

		// The next passage opens later on the same transport, its own ranges.
		await runOnTransport(
			deps,
			() => {
				const model = stageOf(controller)?.model;
				return (
					controller.view.status === 'awaiting' &&
					model?.ranges !== undefined &&
					model.ranges[0].fromBeat > first.ranges![0].fromBeat + 0.5
				);
			},
			0.01,
			20000
		);
		const second = stageOf(controller)!.model;
		expect(second.rounds.map((round) => round.label)).toEqual(['Dm7', 'G7']);
		expect(second.ranges![0].fromBeat).toBeGreaterThan(first.ranges![0].fromBeat);

		// Pause cuts the passage under way; the pause page covers the field.
		controller.pause();
		await drain();
		expect(controller.view.status).toBe('paused');

		// Resume: the counted bar shows the waiting model, no range placed yet…
		controller.resume();
		await runOnTransport(
			deps,
			() => {
				const model = stageOf(controller)?.model;
				return controller.view.status === 'count-in' && model !== undefined && model !== second;
			},
			0.01,
			20000
		);
		expect(stageOf(controller)?.model.ranges).toBeUndefined();
		// …then the new passage opens with its ranges (the reprise).
		await runOnTransport(deps, () => controller.view.status === 'awaiting', 0.01, 20000);
		const resumed = stageOf(controller)!.model;
		expect(resumed.ranges).toHaveLength(2);
		expect(resumed.rounds.map((round) => round.label)).toEqual(['Dm7', 'G7']);

		// The stop: quit, and the summary reads what the settled passage kept.
		controller.quit();
		await drain();
		const attempts = await deps.attempts.listBySession(controller.sessionId);
		expect(attempts).toHaveLength(1);
		const summary = await session.services.sessionSummary(controller.sessionId);
		const line = summary.exercises.find((e) => e.exerciseId === PHRASE_EXERCISE_ID);
		expect(line?.phrase).toEqual({ attacks: 1, readable: 1, admitted: 1, placed: 1 });
		expect(line?.graded).toBe(0);
	});
});

describe('the detail of a phrase passage in the summary (lot 4, section 3)', () => {
	afterEach(() => {
		loadDefinitions({ catalog: CATALOG_FILES });
	});

	it('reads each attack with its change after closing, and again after reopening', async () => {
		const session = await startPhraseSession(1);
		// Fa on the Dm7 beat (admitted, on the beat), then Fa again just after the change
		// (foreign to G7, beyond the 30 ms window).
		await emitAt(session, session.firstBeatS, F_MIDI);
		await emitAt(session, session.changeS + 0.1, F_MIDI);
		await settle(session);

		const read = async (services: AppServices) => {
			const summary = await services.sessionSummary(session.controller.sessionId);
			return summary.exercises.find((e) => e.exerciseId === PHRASE_EXERCISE_ID)?.phrasePassages;
		};
		const expected = (detail: unknown) => {
			const passages = detail as PhrasePassageDetail[];
			expect(passages).toHaveLength(1);
			expect(passages[0].attacks).toHaveLength(2);
			expect(passages[0].attacks[0]).toMatchObject({
				change: 0,
				symbol: 'Dm7',
				readable: true,
				midi: F_MIDI,
				admitted: true,
				placement: 'inside'
			});
			expect(passages[0].attacks[0].offsetMs).toBeCloseTo(0, 0);
			expect(passages[0].attacks[1]).toEqual({
				change: 1,
				symbol: 'G7',
				readable: true,
				midi: F_MIDI,
				admitted: false,
				placement: 'outside',
				offsetMs: null
			});
			// The conserved plan knows both ranges; each has its attack here.
			expect(passages[0].ranges).toEqual([
				{ change: 0, symbol: 'Dm7' },
				{ change: 1, symbol: 'G7' }
			]);
		};
		expected(await read(session.services));

		// After closing: the services reopened on the same stores read the same detail.
		const reopened = harness(session.repos);
		await reopened.services.definitions.ready();
		expected(await read(reopened.services));
	});

	it('tells the silent Dm7 range when only G7 was played', async () => {
		const session = await startPhraseSession(1);
		// One Si on the change: the Dm7 range stays silent, the plan knows both ranges.
		await emitAt(session, session.changeS, B_MIDI);
		await settle(session);
		const summary = await session.services.sessionSummary(session.controller.sessionId);
		const detail = summary.exercises.find((e) => e.exerciseId === PHRASE_EXERCISE_ID)
			?.phrasePassages?.[0];
		expect(detail?.ranges).toEqual([
			{ change: 0, symbol: 'Dm7' },
			{ change: 1, symbol: 'G7' }
		]);
		expect(detail?.attacks.map((attack) => attack.change)).toEqual([1]);
		expect(detail?.attacks[0]).toMatchObject({ symbol: 'G7', admitted: true, placement: 'inside' });
	});

	it('keeps Dm7 in the old summary when the file is replaced under the same name with G7', async () => {
		const session = await startPhraseSession(1);
		await emitAt(session, session.firstBeatS, F_MIDI);
		await settle(session);
		const read = async () =>
			(await session.services.sessionSummary(session.controller.sessionId)).exercises.find(
				(e) => e.exerciseId === PHRASE_EXERCISE_ID
			)?.phrasePassages?.[0];
		expect((await read())?.attacks[0].symbol).toBe('Dm7');

		// The imported file is replaced under the same name: the grid's first chord becomes G7.
		const replaced = JSON.parse(phraseFile());
		replaced.grids[0].chords[0].symbol = 'G7';
		replaced.grids[0].chords[1].symbol = 'Dm7';
		const result = await session.services.definitions.import([
			{ name: 'phrases.json', text: JSON.stringify(replaced) }
		]);
		expect(result.refused).toEqual([]);
		expect(gridChanges(gridById(PHRASE_GRID_ID))[0].symbol).toBe('G7');

		// The old session's summary still tells what was played, not what the grid became.
		const detail = await read();
		expect(detail?.attacks[0].symbol).toBe('Dm7');
		expect(detail?.ranges?.[0].symbol).toBe('Dm7');
		expect(detail?.ranges?.[1].symbol).toBe('G7');
	});
});

describe('the catalog phrase exercise (lot 4, section 4)', () => {
	afterEach(() => {
		loadDefinitions({ catalog: CATALOG_FILES });
	});

	it('is listed with its two levels and plays at the chosen one on iohefy-a', async () => {
		const { services, deps } = harness();
		await services.definitions.ready();
		const entry = (await services.library()).find((e) => e.exerciseId === GRID_PHRASE_ID);
		expect(entry?.playable).toBe(true);
		expect(entry?.selectableLevels).toBe(2);
		expect(entry?.title.fr).toBe('Phrase sur la grille');

		await deps.settings.update({ latency: { note: { ms: LATENCY_MS, provenance: 'system' } } });
		const controller = await services.startExercise(GRID_PHRASE_ID, { level: 2 });
		await controller.ready?.();
		await controller.start();
		await runOnTransport(deps, () => controller.view.status === 'awaiting');

		// The chart of iohefy-a, followed from the transport's own instants.
		const stage = controller.view.stage as {
			view: string;
			model: { rounds: { label: string }[]; ranges?: unknown[] };
		} | null;
		expect(stage?.view).toBe('grid-scroll');
		expect(stage?.model.rounds.map((round) => round.label)).toEqual(
			gridChanges(gridById('iohefy-a')).map((change) => change.symbol)
		);
		expect(stage?.model.ranges).toHaveLength(9);

		// The grid's first beat, read on the transport's clicks as in the imported proof.
		const clicks = deps.sounds
			.emitted()
			.filter(({ sound }) => sound === 'click-accent' || sound === 'click');
		const firstBeatS = clicks[4].time;
		// Fa on the Dm7 beat: admitted, on the beat.
		const rawS = firstBeatS + LATENCY_MS / 1000;
		await runOnTransport(deps, () => deps.clock.now() >= rawS, 0.001, 10000);
		deps.detector.emitNote({
			time: rawS,
			midi: F_MIDI,
			frequencyHz: frequencyOf(F_MIDI),
			clarity: 0.9
		});
		// Let the passage (eight bars at 100 bpm) settle, then stop.
		await runOnTransport(
			deps,
			() => deps.clock.now() >= firstBeatS + 8 * 4 * BEAT_S + 0.3,
			0.01,
			20000
		);
		controller.quit();
		await drain();

		const summary = await services.sessionSummary(controller.sessionId);
		const line = summary.exercises.find((e) => e.exerciseId === GRID_PHRASE_ID);
		expect(line?.phrase).toEqual({ attacks: 1, readable: 1, admitted: 1, placed: 1 });
		expect(line?.phrasePassages?.[0].attacks[0]).toMatchObject({
			change: 0,
			symbol: 'Dm7',
			midi: F_MIDI,
			admitted: true,
			placement: 'inside'
		});
	});
});
