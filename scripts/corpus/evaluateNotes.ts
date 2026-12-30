/**
 * By default replay unmodified WAVs through the two production sensors, including attack notice delay.
 * node --experimental-transform-types --import ./scripts/corpus/register-extensionless.mjs \
 *   scripts/corpus/evaluateNotes.ts corpus/raw <unpacked diagnostic directory> ...
 * --input=micro or --input=di isolates one source. --app-gain applies the saved
 * built-in mic gain to raw corpus WAVs. Diagnostic recordings already include gain.
 * --compare requires event-for-event parity with the local engine.
 * --roots scores the lone roots of ancrer takes.
 * --fast assembles an artificial run from the isolated notes instead.
 */
import { isDeepStrictEqual } from 'node:util';
import type {
	ChordExpectation,
	ChordReport,
	AttackEvent,
	NoteRejection
} from '../../src/lib/application/ports';
import { PresenceChordVerifier } from '../../src/lib/infrastructure/audio/chords/PresenceChordVerifier.ts';
import {
	sonemeEngine,
	localEngine,
	type DetectionEngine
} from '../../src/lib/infrastructure/audio/detectionEngine.ts';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseTriad, triadKey } from '../../src/lib/corpus/triads.ts';
import { acceptableMidis } from '../../src/lib/domain/music/fretboard.ts';
import type { LocateItem } from '../../src/lib/domain/music/items.ts';
import { WebAudioAttackDetector } from '../../src/lib/infrastructure/audio/attacks/WebAudioAttackDetector.ts';
import { FakeFrameSource } from '../../src/lib/infrastructure/audio/chords/testing/frames.ts';
import { PresenceNoteDetector } from '../../src/lib/infrastructure/audio/detection/PresenceNoteDetector.ts';
import {
	isBuiltInMicLabel,
	scaleSamples
} from '../../src/lib/infrastructure/audio/input/inputGain.ts';
import { loadTake, readWavFile, type WavFile } from './loadTake.ts';
import {
	roundPlanFromRecord,
	type RoundPlanRecord
} from '../../src/lib/application/session/series/recordResponse.ts';
import { Fraction } from '../../src/lib/domain/time/fraction.ts';
import { createTempoMap } from '../../src/lib/domain/time/tempoMap.ts';
import { responseZones } from '../../src/lib/domain/time/modes/firstAnswerTimes.ts';
import { roundTimes } from '../../src/lib/domain/time/modes/times.ts';

interface Target {
	zone?: { opensS: number; captureEndS: number };
	time: number;
	midis: number[];
	contested?: boolean;
}
interface Heard {
	time: number;
	midi: number;
}
interface Change {
	at: number;
	expectation: ChordExpectation | null;
}
interface Take {
	changes?: Change[];
	wav: string;
	gain?: number;
	targets: Target[];
}

// Isolated matrix targets have no session. Diagnostic takes use their recorded response zones.
const EARLY_S = 0.25;
const LATE_S = 0.5;
export function scoreNotes(targets: Target[], heard: Heard[], rejected: number[]) {
	const seen = new Set(heard.map((n) => n.time));
	const result = {
		total: targets.length,
		correct: 0,
		wrong: 0,
		missed: 0,
		extra: heard.length,
		duplicates: heard.length - seen.size,
		alsoRejected: rejected.filter((time) => seen.has(time)).length,
		contested: 0,
		recovered: 0
	};
	let end = -Infinity;
	for (const target of targets) {
		const start = target.zone?.opensS ?? target.time - EARLY_S;
		if (start <= end) throw new Error('Overlapping or unordered note targets');
		end = target.zone?.captureEndS ?? target.time + LATE_S;
		const first = heard.find((n) => n.time >= start && n.time <= end);
		if (target.contested) result.contested++;
		if (!first) {
			result.missed++;
			continue;
		}
		result.extra--;
		if (target.midis.includes(first.midi)) {
			result.correct++;
			if (target.contested) result.recovered++;
		} else result.wrong++;
	}
	return result;
}

const SIXTEENTH_S = 0.1;
const RUN_LEAD_S = 0.25;
const ENERGY_S = 0.015;
const FADE_S = 0.005;
const MATCH_S = 0.045;

/** Synthetic stress test only. Cut by the largest energy rise near each label,
 * independently of both sensors. No pitch, time stretch or level adjustment.
 */
export function fastRun(wav: WavFile, isolated: Target[]) {
	const { sampleRate: rate, samples: raw } = wav;
	const size = Math.round(rate * SIXTEENTH_S);
	const fade = Math.round(rate * FADE_S);
	const width = Math.round(rate * ENERGY_S);
	const samples = new Float32Array(
		Math.ceil(rate * (2 * RUN_LEAD_S + isolated.length * SIXTEENTH_S))
	);
	const targets = isolated.map(({ time: beat, midis }, index) => {
		const from = Math.max(width, Math.round((beat - EARLY_S) * rate));
		const until = Math.min(raw.length - size, Math.round((beat + LATE_S) * rate));
		if (until <= from) throw new Error('Missing audio around note');
		let best = -Infinity;
		let onset = from;
		for (let i = from; i < until; i += Math.max(1, Math.round(rate / 1000))) {
			let rise = 0;
			for (let j = 0; j < width; j++) rise += raw[i + j] ** 2 - raw[i - width + j] ** 2;
			if (rise > best) {
				best = rise;
				onset = i;
			}
		}
		const time = RUN_LEAD_S + index * SIXTEENTH_S;
		const offset = Math.round(time * rate);
		for (let j = 0; j < size; j++)
			samples[offset + j] = raw[onset + j] * Math.min(1, (size - j) / fade);
		return { time, midis, zone: { opensS: time - MATCH_S, captureEndS: time + MATCH_S } };
	});
	return { samples, sampleRate: rate, targets };
}

// Replay the shared input once per implementation. Compare timestamps, delivery
// blocks, rejections and every chord reading, not only the final score.
function replay(
	sampleRate: number,
	samples: Float32Array,
	engine: DetectionEngine,
	changes: Change[] = []
) {
	const source = new FakeFrameSource(sampleRate, samples);
	let now = 0;
	const attacks: AttackEvent[] = [],
		notes: Heard[] = [],
		rejected: NoteRejection[] = [],
		reports: ChordReport[] = [],
		delivered: number[] = [];
	source.onFrame((frame) => {
		now = frame.frameTime + frame.samples.length / sampleRate;
	});
	const sensor = new WebAudioAttackDetector(source, { engine });
	const detector = new PresenceNoteDetector(source, sensor, engine);
	sensor.onAttack((a) => attacks.push(a));
	detector.onNote((n) => {
		notes.push(n);
		delivered.push(now);
	});
	detector.onRejected((r) => rejected.push(r));
	const verifier = changes.length ? new PresenceChordVerifier(source, sensor, { engine }) : null;
	verifier?.onReport((r) => reports.push(r));
	for (const { at, expectation } of changes) {
		source.playUntil(at);
		verifier?.expect(expectation);
	}
	source.playUntil();
	verifier?.expect(null);
	return { attacks, notes, rejected, reports, delivered };
}

function evaluate(takes: Take[], fast: boolean, compare: boolean) {
	let attacks = 0,
		chordReports = 0,
		finals = 0;
	const totals = scoreNotes([], [], []);
	const delays: number[] = [];
	for (const take of takes) {
		const audio = readWavFile(take.wav);
		if (take.gain && take.gain !== 1) audio.samples = scaleSamples(audio.samples, take.gain);
		const { sampleRate, samples, targets } = fast
			? fastRun(audio, take.targets)
			: { ...audio, targets: take.targets };
		const run = replay(sampleRate, samples, sonemeEngine, take.changes);
		if (compare) {
			const baseline = replay(sampleRate, samples, localEngine, take.changes);
			for (const key of Object.keys(run) as (keyof typeof run)[]) {
				if (!isDeepStrictEqual(run[key], baseline[key]))
					throw Error('Local/Soneme mismatch in ' + key + ' for ' + take.wav);
			}
		}
		attacks += run.attacks.length;
		chordReports += run.reports.length;
		finals += run.reports.filter((r) => r.final).length;
		const notes = run.notes,
			rejected = run.rejected.map((r) => r.time);
		notes.forEach((n, i) => delays.push((run.delivered[i] - n.time) * 1000));
		const result = scoreNotes(targets, notes, rejected);
		for (const key of Object.keys(result) as (keyof typeof result)[]) totals[key] += result[key];
	}
	delays.sort((a, b) => a - b);
	const percentile = (p: number) =>
		delays.length ? Math.round(delays[Math.floor(p * (delays.length - 1))]) : null;
	return {
		takes: takes.length,
		compare,
		attacks,
		chordReports,
		finals,
		...totals,
		p50ms: percentile(0.5),
		p95ms: percentile(0.95),
		maxMs: percentile(1)
	};
}

interface Diagnostic {
	sessions: { id: string; startedAt: number; latencyMs: number }[];
	attempts: {
		sessionId: string;
		contested?: boolean;
		plan: RoundPlanRecord;
	}[];
}
const readJson = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
// Only intact, single-input takes. Targets are prompts, not transcriptions of what was played.
function diagnostics(dir: string): Take[] {
	const data: Diagnostic = readJson(join(dir, 'apprentissage.json'));
	const takes: Take[] = [];
	for (const name of readdirSync(join(dir, 'prises'))) {
		const path = join(dir, 'prises', name);
		if (!existsSync(join(path, 'prise.json'))) continue;
		const meta = readJson(join(path, 'prise.json'));
		const sessions = data.sessions.filter((s) => Math.abs(s.startedAt - meta.startedAt) < 3000);
		if (sessions.length !== 1 || meta.truncated || meta.gaps?.length || meta.audioStartTime == null)
			throw new Error('Need an intact take with one matching session: ' + name);
		const [session] = sessions;
		const targets = data.attempts
			.filter(
				({ sessionId, plan }) =>
					sessionId === session.id &&
					plan?.expectations[0]?.sensor === 'note' &&
					plan.expectations[1]?.sensor === 'chord' &&
					(plan.expectations[0].content?.value as { family?: string })?.family === 'note-places'
			)
			.map(({ plan: record, contested }) => {
				const { tempo, startAudioS } = record;
				if (!tempo || startAudioS === undefined) throw new Error('Missing timing data for anchor');
				const plan = roundPlanFromRecord(record);
				const time = startAudioS + session.latencyMs / 1000 - meta.audioStartTime;
				const start = Fraction.parse(tempo.at);
				const map = createTempoMap(time, [
					{ at: start, bpm: tempo.bpm, unit: Fraction.parse(tempo.unit) }
				]);
				const clock = { start, map };
				const [zone] = responseZones(plan, clock, roundTimes(plan, clock));
				const content = plan.expectations[0].content?.value as { index: LocateItem };
				return { time, zone, midis: acceptableMidis(content.index), contested };
			})
			.sort((a, b) => a.time - b.time);
		if (targets.length) {
			const changes: Change[] = [];
			const journal = join(path, 'evenements.jsonl');
			if (existsSync(journal))
				for (const line of readFileSync(journal, 'utf8').split('\n')) {
					if (!line.trim()) continue;
					const e = JSON.parse(line);
					if (e.kind === 'chord.expectation') {
						const data = e.data as ChordExpectation | null;
						changes.push({
							at: e.audioTime - meta.audioStartTime,
							expectation: data ? { ...data, opensAt: data.opensAt - meta.audioStartTime } : null
						});
					}
				}
			takes.push({ wav: join(path, 'audio.wav'), targets, changes });
		}
	}
	return takes;
}

export function anchorLabelMismatch(name: string, chord: string) {
	return !name.startsWith('ancrer_' + triadKey(parseTriad(chord)) + '_');
}

function corpus(dir: string, roots: boolean, input: string | undefined, appGain: boolean): Take[] {
	const prefix = roots ? 'ancrer_' : 'noter_';
	return readdirSync(dir)
		.filter((name) => name.startsWith(prefix) && name.endsWith('.json'))
		.sort()
		.map((name) => ({ name, ...loadTake(dir, name) }))
		.filter(({ meta }) => !input || meta.input.kind === input)
		.map(({ name, meta, events }) => {
			if (roots) {
				const chords = new Set(events.map((e) => e.voicing.chord));
				for (const chord of chords) {
					if (anchorLabelMismatch(name, chord))
						console.warn(name, 'annotated as', chord, '— check the label. Kept in totals.');
				}
			}
			return {
				wav: meta.wav,
				gain:
					appGain && isBuiltInMicLabel(meta.input.deviceLabel) ? (meta.input.builtInGain ?? 1) : 1,
				targets: events
					.filter((e) => e.ok && e.kind === 'root')
					.map((e) => ({ time: e.timeSec, midis: [e.note!.midi] }))
			};
		});
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
	const compare = process.argv.includes('--compare');
	const fast = process.argv.includes('--fast');
	const roots = process.argv.includes('--roots');
	const input = process.argv.find((arg) => arg.startsWith('--input='))?.slice('--input='.length);
	const appGain = process.argv.includes('--app-gain');
	const dirs = process.argv
		.slice(2)
		.filter(
			(arg) => !['--compare', '--fast', '--roots', '--app-gain', '--input=' + input].includes(arg)
		);
	if (!dirs.length) throw new Error('Missing corpus or diagnostic directory');
	for (const dir of dirs) {
		const diagnostic = existsSync(join(dir, 'apprentissage.json'));
		if (diagnostic && (input || appGain)) throw new Error('Input options require raw corpus takes');
		if (roots && diagnostic) throw new Error('--roots requires an ancrer corpus');
		if (fast && (diagnostic || roots)) throw new Error('--fast requires isolated matrix takes');
		const takes = diagnostic ? diagnostics(dir) : corpus(dir, roots, input, appGain);
		if (!takes.length) throw new Error('No matching takes in ' + dir);
		console.log(
			dir,
			input ?? 'all',
			appGain ? 'app gain' : 'as stored',
			fast ? 'synthetic 100 ms' : 'recorded',
			evaluate(takes, fast, compare)
		);
	}
}
