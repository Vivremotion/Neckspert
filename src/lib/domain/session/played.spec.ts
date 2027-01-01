import { describe, expect, it } from 'vitest';
import { responseAttempt, type AttemptOverrides } from '$lib/testing/attempts';
import { roundMemberContents } from '$lib/domain/exercise/passage/contents';
import { passageRound } from '$lib/domain/exercise/passage/round';
import { gridById, gridChanges, gridFromJson, registerGrid } from '$lib/domain/grid';
import type { Attempt, ResponseVerdict } from '$lib/domain/types';
import { GESTURE_JAM, RHYTHM_OFFBEATS } from '$lib/testing/catalog';
import { shapeId } from '$lib/testing/shapes';
import { summaryMisses } from './misses';
import { summarizePlayed } from './played';

const IOHEFY = gridChanges(gridById('iohefy-a'));
const INDEX = { key: 'grid=iohefy-a', of: { grid: 'iohefy-a' } };

/** The plan a change of the jam kept, as the record writes its expectations: its member content. */
function planOf(index: number) {
	const item = { grid: 'iohefy-a', index };
	const round = passageRound(GESTURE_JAM, INDEX, {}, item, index, IOHEFY.length);
	const [{ content }] = roundMemberContents(GESTURE_JAM, round);
	return { expectations: [{ sensor: 'chord', content: { kind: 'member', value: content } }] };
}

function change(
	exerciseId: string,
	passageId: string,
	index: number,
	verdict: ResponseVerdict,
	decided: string | null = null,
	extra: AttemptOverrides = {}
): Attempt {
	const passage = { id: passageId, index: INDEX.key, rank: index, each: {} };
	return responseAttempt({
		id: Number(`${passageId.length}${index}`),
		sessionId: 's1',
		exerciseId,
		skill: 'grid-reading',
		cardKey: `grid-reading:iohefy-a#${index}`,
		phase: 'free',
		temperature: 'hot',
		promptedAt: index,
		tempoBpm: 80,
		leadBeats: null,
		timingOffsetMs: null,
		reactionMs: null,
		correct: verdict !== 'wrong',
		verdict,
		data: {
			item: { grid: 'iohefy-a', index },
			passage,
			answer: decided === null ? null : { decided },
			confusion: null
		},
		observations: [],
		...extra,
		plan: planOf(index)
	});
}

/** A change as an attempt stored before the passages kept it: its whole change, no passage. */
function before(passageId: string, index: number, decided: string | null, id: number): Attempt {
	const attempt = change('grid-reading', passageId, index, 'wrong', decided, { id });
	return {
		...attempt,
		plan: null,
		data: {
			item: {
				rule: 'jam',
				element: 'jam:iohefy-a',
				passageId,
				index,
				changes: IOHEFY,
				symbol: IOHEFY[index].symbol,
				chord: 'D|min',
				sets: [[3, 2, 1]],
				previous: null
			},
			answer: decided === null ? null : { decided },
			confusion: { kind: 'none', part: 'chord' }
		}
	};
}

/** A cycle of a figure exercise, as the series stores it. */
function cycle(success: boolean, extra: Partial<Attempt> = {}): Attempt {
	return {
		sessionId: 's1',
		exerciseId: RHYTHM_OFFBEATS.id,
		skill: 'inner-pulse',
		success,
		tempoBpm: 80,
		promptedAt: 0,
		data: { level: 0 },
		...extra
	} as unknown as Attempt;
}

describe('summarizePlayed of a session of changes', () => {
	it('counts the passages played and passed, and the changes right and in time, by exercise', () => {
		const ok = Array.from({ length: 10 }, (_, i) => change('grid-reading', 'p1', i % 9, 'perfect'));
		const failed = [
			change('grid-reading', 'p2', 0, 'perfect'),
			change('grid-reading', 'p2', 1, 'offbeat')
		];
		const exercises = summarizePlayed({
			executions: [
				{ exerciseId: 'inversion-run', tempoBpm: 90 },
				{ exerciseId: 'grid-reading', tempoBpm: 80 }
			],
			attempts: [...ok, ...failed]
		});
		// The link, met with no change played, has no line.
		expect(exercises).toEqual([
			{
				exerciseId: 'grid-reading',
				rounds: 12,
				graded: 12,
				passed: 11,
				level: null,
				tempo: { first: 80, last: 80 },
				inPassages: true,
				passages: { played: 2, graded: 2, passed: 1 }
			}
		]);
	});

	it('reads the changes by their passage, whatever their skill, and nothing else', () => {
		const ofAnySkill = change('grid-reading', 'p1', 0, 'perfect', null, { skill: 'another-skill' });
		const noPassage = change('grid-reading', 'p1', 1, 'wrong');
		const [line] = summarizePlayed({
			executions: [{ exerciseId: 'grid-reading', tempoBpm: 80 }],
			attempts: [ofAnySkill, { ...noPassage, data: { item: { grid: 'iohefy-a', index: 1 } } }]
		});
		expect(line).toMatchObject({
			exerciseId: 'grid-reading',
			rounds: 1,
			graded: 1,
			passed: 1,
			inPassages: true,
			passages: { played: 1, graded: 1, passed: 1 }
		});
	});

	it('tells the first and the last tempo played', () => {
		const at80 = [0, 1].map((i) => change('grid-reading', 'p1', i, 'perfect'));
		const at85 = [0, 1].map((i) =>
			change('grid-reading', 'p2', i, 'perfect', null, { tempoBpm: 85 })
		);
		const [line] = summarizePlayed({
			executions: [{ exerciseId: 'grid-reading', tempoBpm: 80 }],
			attempts: [...at80, ...at85]
		});
		expect(line.tempo).toEqual({ first: 80, last: 85 });
	});

	it('sums each grid of an exercise apart, at its own tempo', () => {
		const ballad = Array.from({ length: 10 }, (_, i) =>
			change('grid-reading', 'p1', i % 9, 'perfect', null, { scope: 'iohefy-a' })
		);
		const blues = [
			change('grid-reading', 'p2', 0, 'wrong', null, { scope: 'blues-f', tempoBpm: 100 })
		];
		const exercises = summarizePlayed({
			executions: [
				{ exerciseId: 'grid-reading', scope: 'iohefy-a', tempoBpm: 80 },
				{ exerciseId: 'grid-reading', scope: 'blues-f', tempoBpm: 100 }
			],
			attempts: [...ballad, ...blues]
		});
		expect(exercises).toEqual([
			{
				exerciseId: 'grid-reading',
				scope: 'iohefy-a',
				rounds: 10,
				graded: 10,
				passed: 10,
				level: null,
				tempo: { first: 80, last: 80 },
				inPassages: true,
				passages: { played: 1, graded: 1, passed: 1 }
			},
			{
				exerciseId: 'grid-reading',
				scope: 'blues-f',
				rounds: 1,
				graded: 1,
				passed: 0,
				level: null,
				tempo: { first: 100, last: 100 },
				inPassages: true,
				passages: { played: 1, graded: 1, passed: 0 }
			}
		]);
	});

	it('sums up a session played before the passages: grouped by the passage its changes kept', () => {
		const heard = shapeId('D', 'maj', [3, 2, 1], '7-7-5');
		const [line] = summarizePlayed({
			executions: [{ exerciseId: 'grid-reading', tempoBpm: 80 }],
			attempts: [
				before('old-1', 0, heard, 1),
				before('old-1', 1, null, 2),
				before('old-2', 0, null, 3)
			]
		});
		expect(line).toMatchObject({
			rounds: 3,
			graded: 3,
			passed: 0,
			tempo: { first: 80, last: 80 },
			inPassages: true,
			passages: { played: 2, graded: 2, passed: 0 }
		});
	});
});

describe('summarizePlayed of a figure exercise', () => {
	it('counts its cycles and those that passed, whatever an old attempt kept of its aids', () => {
		const [line] = summarizePlayed({
			executions: [{ exerciseId: RHYTHM_OFFBEATS.id, tempoBpm: 80 }],
			attempts: [
				cycle(true, { aids: ['listen'] }),
				cycle(true, { aids: ['aid-level'] }),
				cycle(true),
				cycle(false)
			],
			level: () => ({ shown: 3, of: 4 })
		});
		expect(line).toEqual({
			exerciseId: RHYTHM_OFFBEATS.id,
			rounds: 4,
			graded: 4,
			passed: 3,
			level: { shown: 3, of: 4 },
			tempo: { first: 80, last: 80 },
			inPassages: false,
			passages: null
		});
	});

	it('leaves out the attempts of another exercise, and reads a tempo from its rounds without an execution', () => {
		const exercises = summarizePlayed({
			executions: [],
			attempts: [cycle(true, { tempoBpm: 90 }), cycle(true, { tempoBpm: 95 })]
		});
		expect(exercises).toHaveLength(1);
		expect(exercises[0]).toMatchObject({ rounds: 2, tempo: { first: 90, last: 95 } });
	});

	it('gives no line to an exercise played alone with nothing played and no level told', () => {
		expect(
			summarizePlayed({
				executions: [{ exerciseId: 'grid-in-direction', tempoBpm: 80 }],
				attempts: [],
				alone: 'grid-in-direction',
				level: () => null
			})
		).toEqual([]);
	});

	it('keeps the line of the exercise played alone, its level told, even without a cycle', () => {
		const exercises = summarizePlayed({
			executions: [],
			attempts: [],
			alone: RHYTHM_OFFBEATS.id,
			level: () => ({ shown: 1, of: 4 })
		});
		expect(exercises).toEqual([
			expect.objectContaining({
				exerciseId: RHYTHM_OFFBEATS.id,
				rounds: 0,
				passed: 0,
				level: { shown: 1, of: 4 },
				tempo: null
			})
		]);
	});
});

describe('summarizePlayed of a session of several exercises and scopes', () => {
	it('gives a line per exercise and scope, in the order first played, free time without a tempo', () => {
		const exercises = summarizePlayed({
			executions: [
				{ exerciseId: 'identify-note', tempoBpm: null },
				{ exerciseId: 'locate-note-string', tempoBpm: 80 }
			],
			attempts: [
				cycle(true, { exerciseId: 'locate-note-string', tempoBpm: 80 }),
				cycle(false, { exerciseId: 'identify-note', tempoBpm: null }),
				cycle(true, { exerciseId: 'locate-note-string', scope: 'x', tempoBpm: 80 })
			]
		});
		expect(exercises.map((line) => [line.exerciseId, line.scope, line.tempo])).toEqual([
			['identify-note', undefined, null],
			['locate-note-string', undefined, { first: 80, last: 80 }],
			['locate-note-string', 'x', { first: 80, last: 80 }]
		]);
	});
});

describe('summarizePlayed of an exercise no file defines (D2)', () => {
	it('keeps its line with what its attempts say: no level, its changes but not its passages', () => {
		const exercises = summarizePlayed({
			executions: [
				{ exerciseId: 'gesture-unknown', tempoBpm: 80 },
				{ exerciseId: 'grid-reading', tempoBpm: 80 }
			],
			attempts: [
				change('gesture-unknown', 'p1', 0, 'perfect'),
				change('gesture-unknown', 'p1', 1, 'wrong'),
				change('grid-reading', 'p2', 0, 'perfect')
			]
		});
		expect(exercises.map((line) => line.exerciseId)).toEqual(['gesture-unknown', 'grid-reading']);
		// Its threshold is unknown: its passages are not counted, its changes are.
		expect(exercises[0]).toMatchObject({
			rounds: 2,
			passed: 1,
			level: null,
			tempo: { first: 80, last: 80 },
			inPassages: true,
			passages: null
		});
	});
});

describe('summaryMisses', () => {
	it('lists the missed changes with the shape heard and the closest admitted, and their contest', () => {
		const heard = shapeId('D', 'maj', [3, 2, 1], '7-7-5');
		expect(
			summaryMisses([
				change('grid-reading', 'p1', 0, 'wrong', heard, { id: 7 }),
				change('grid-reading', 'p1', 1, 'wrong', null, { id: 8, contested: true }),
				change('grid-reading', 'p1', 2, 'perfect', null, { id: 9 })
			])
		).toEqual([
			{
				attemptId: 7,
				exerciseId: 'grid-reading',
				symbol: 'Dm7',
				heard: '7-7-5',
				expected: '7-6-5',
				contested: false
			},
			{
				attemptId: 8,
				exerciseId: 'grid-reading',
				symbol: 'G7',
				heard: null,
				expected: '0-0-0',
				contested: true
			}
		]);
	});

	it('leaves out the changes of an exercise no file defines as one that plays passages, and any round outside a passage', () => {
		expect(
			summaryMisses([
				change('gesture-unknown', 'p1', 0, 'wrong'),
				cycle(false, { id: 3, correct: false } as Partial<Attempt>)
			])
		).toEqual([]);
	});

	it('tells the misses of a session played before the passages, nothing drawn as due', () => {
		const heard = shapeId('D', 'maj', [3, 2, 1], '7-7-5');
		const misses = summaryMisses([
			before('old-1', 0, heard, 1),
			before('old-1', 1, null, 2),
			before('old-2', 0, null, 3)
		]);
		expect(misses.map((miss) => [miss.symbol, miss.heard, miss.expected])).toEqual([
			['Dm7', '7-7-5', null],
			['G7', null, null],
			['Dm7', null, null]
		]);
	});

	it('names a link’s miss by its chord', () => {
		const attempt = change('inversion-run', 'p1', 0, 'wrong', null, { id: 4 });
		const linked = {
			...attempt,
			plan: null,
			data: {
				item: { voicing: 'D#|min|3:5,2:1,1:b3', frets: [3, 4, 2] },
				passage: { id: 'p1', index: 'chord=Ebm;strings=3,2,1', rank: 0, each: {} },
				answer: null,
				confusion: null
			}
		};
		expect(summaryMisses([linked]).map((miss) => [miss.symbol, miss.expected])).toEqual([
			['Ebm', null]
		]);
	});
});

describe('descriptive rounds', () => {
	/** A round of the offbeats, graded (`success` a boolean) or descriptive (null). */
	const plain = (success: boolean | null, id: number): Attempt =>
		responseAttempt({
			id,
			sessionId: 's1',
			exerciseId: RHYTHM_OFFBEATS.id,
			skill: 'figure-independence',
			cardKey: 'figure-independence:offbeats-1@0',
			phase: 'free',
			temperature: 'hot',
			promptedAt: id,
			tempoBpm: 80,
			leadBeats: null,
			timingOffsetMs: null,
			reactionMs: null,
			correct: success,
			verdict: { relation: 'cycle', version: 1, value: { passed: success === true } },
			success,
			data: null,
			observations: []
		});

	it('keeps the rounds played apart from those graded, and counts the passed ones', () => {
		const lines = summarizePlayed({
			executions: [],
			attempts: [plain(true, 1), plain(null, 2), plain(false, 3)]
		});
		expect(lines).toHaveLength(1);
		expect(lines[0]).toMatchObject({ rounds: 3, graded: 2, passed: 1 });
	});

	it('tells no graded round and no passed one when every round is descriptive', () => {
		const lines = summarizePlayed({ executions: [], attempts: [plain(null, 1)] });
		expect(lines[0]).toMatchObject({ rounds: 1, graded: 0, passed: 0 });
	});

	it('keeps a descriptive change out of the missed changes', () => {
		const heard = shapeId('D', 'maj', [3, 2, 1], '7-7-5');
		const graded = change('grid-reading', 'p1', 0, 'wrong', heard, { id: 7 });
		const descriptive = {
			...change('grid-reading', 'p1', 1, 'wrong', null, { id: 8 }),
			correct: null,
			success: null,
			verdict: { relation: 'phrase', version: 1, value: { attacks: [] } }
		};
		const misses = summaryMisses([graded, descriptive]);
		expect(misses.map((miss) => miss.attemptId)).toEqual([7]);
	});
});

describe('summarizePlayed, phrase rounds', () => {
	/** A phrase attempt: its report in the verdict, no global decision. */
	const phrase = (id: number, attacks: object[]): Attempt =>
		responseAttempt({
			id,
			sessionId: 's1',
			exerciseId: RHYTHM_OFFBEATS.id,
			skill: 'figure-independence',
			cardKey: 'figure-independence:offbeats-1@0',
			phase: 'free',
			temperature: 'hot',
			promptedAt: id,
			tempoBpm: 80,
			leadBeats: null,
			timingOffsetMs: null,
			reactionMs: null,
			correct: null,
			verdict: { relation: 'phrase', version: 1, value: { attacks } },
			success: null,
			data: null,
			observations: []
		});

	const attack = (expectation: number, correct: boolean | null, placement: string) => ({
		expectation,
		time: 0.1 * expectation,
		readable: correct !== null,
		judged: correct === null ? null : { correct, answer: { midi: 65 }, confusion: null },
		placement,
		offsetMs: placement === 'inside' ? 0 : null
	});

	it('sums the descriptive counts of its phrase rounds, each attack counted once', () => {
		const lines = summarizePlayed({
			executions: [],
			attempts: [
				phrase(1, [attack(0, true, 'inside'), { ...attack(0, false, 'inside'), time: 0.05 }]),
				phrase(2, [attack(1, null, 'inside'), { ...attack(1, true, 'outside'), time: 0.15 }]),
				// A graded round beside them keeps its own counts.
				responseAttempt({
					id: 3,
					sessionId: 's1',
					exerciseId: RHYTHM_OFFBEATS.id,
					skill: 'figure-independence',
					cardKey: 'figure-independence:offbeats-1@0',
					phase: 'free',
					temperature: 'hot',
					promptedAt: 3,
					tempoBpm: 80,
					leadBeats: null,
					timingOffsetMs: null,
					reactionMs: null,
					correct: null,
					verdict: { relation: 'cycle', version: 1, value: { passed: true } },
					success: true,
					data: null,
					observations: []
				})
			]
		});
		expect(lines).toHaveLength(1);
		expect(lines[0]).toMatchObject({ rounds: 3, graded: 1, passed: 1 });
		expect(lines[0].phrase).toEqual({ attacks: 4, readable: 3, admitted: 2, placed: 3 });
	});

	it('tells no phrase counts on a line without a phrase round', () => {
		const lines = summarizePlayed({
			executions: [],
			attempts: [
				responseAttempt({
					id: 1,
					sessionId: 's1',
					exerciseId: RHYTHM_OFFBEATS.id,
					skill: 'figure-independence',
					cardKey: 'figure-independence:offbeats-1@0',
					phase: 'free',
					temperature: 'hot',
					promptedAt: 1,
					tempoBpm: 80,
					leadBeats: null,
					timingOffsetMs: null,
					reactionMs: null,
					correct: null,
					verdict: { relation: 'cycle', version: 1, value: { passed: true } },
					success: true,
					data: null,
					observations: []
				})
			]
		});
		expect(lines[0].phrase).toBeUndefined();
	});
});

describe('summarizePlayed, the detail of a phrase passage', () => {
	/** A phrase attempt on a grid, its passage and items conserved as the recorder writes them. */
	function gridPhrase(
		id: number,
		attacks: object[],
		over: {
			items?: unknown;
			passageId?: string;
			exerciseId?: string;
			data?: unknown;
			plan?: unknown;
		} = {}
	): Attempt {
		// Items as the recorder conserves them since the symbols are kept at play time.
		const items =
			over.items === undefined
				? IOHEFY.map((change, index) => ({ grid: 'iohefy-a', index, symbol: change.symbol }))
				: over.items;
		return responseAttempt({
			id,
			sessionId: 's1',
			exerciseId: over.exerciseId ?? GESTURE_JAM.id,
			skill: 'grid-reading',
			cardKey: `grid-reading:iohefy-a#0`,
			phase: 'free',
			temperature: 'hot',
			promptedAt: id,
			tempoBpm: 100,
			leadBeats: null,
			timingOffsetMs: null,
			reactionMs: null,
			correct: null,
			verdict: { relation: 'phrase', version: 1, value: { attacks } },
			success: null,
			data:
				over.data === undefined
					? {
							item: { grid: 'iohefy-a', index: 0 },
							level: 0,
							passage: { id: over.passageId ?? 's:0', index: INDEX.key, rank: 0, each: {}, items }
						}
					: over.data,
			plan: over.plan === undefined ? null : over.plan,
			observations: []
		});
	}

	let clock = 0;
	const heard = (
		expectation: number,
		midi: number,
		correct: boolean,
		placement: 'inside' | 'outside' | null,
		offsetMs: number | null
	) => ({
		expectation,
		time: (clock += 0.1),
		readable: true,
		judged: { correct, answer: { midi }, confusion: null },
		placement,
		offsetMs
	});

	/** The plan record a phrase round keeps: one range per change, as fractions text. */
	const planOf = (ranges: number) => ({
		expectations: Array.from({ length: ranges }, (_, i) => ({
			at: `${i}/4`,
			span: { until: `${i + 1}/4` },
			role: 'target',
			sensor: 'note',
			content: null,
			window: { ms: 30 },
			bar: 0
		})),
		length: `${ranges}/4`,
		policy: { unit: 'response', verdict: 'phrase', pairing: { mode: 'phrase' } },
		mutedBars: [],
		startAudioS: 1
	});

	it('tells each attack with its change, the pitch read, its membership and its placement', () => {
		const lines = summarizePlayed({
			executions: [],
			attempts: [
				gridPhrase(1, [
					heard(0, 65, true, 'inside', 0),
					heard(4, 71, false, 'inside', -30),
					heard(4, 71, true, 'outside', null)
				])
			]
		});
		expect(lines[0].phrasePassages).toEqual([
			{
				passage: 's:0',
				attacks: [
					{
						change: 0,
						symbol: 'Dm7',
						readable: true,
						midi: 65,
						admitted: true,
						placement: 'inside',
						offsetMs: 0
					},
					{
						change: 4,
						symbol: 'Cmaj7',
						readable: true,
						midi: 71,
						admitted: false,
						placement: 'inside',
						offsetMs: -30
					},
					{
						change: 4,
						symbol: 'Cmaj7',
						readable: true,
						midi: 71,
						admitted: true,
						placement: 'outside',
						offsetMs: null
					}
				]
			}
		]);
		expect(lines[0].phrasePassages?.[0].ranges).toBeUndefined();
	});

	it('distinguishes an unreadable reading, a readable one without judgment, and a placement not evaluated', () => {
		const lines = summarizePlayed({
			executions: [],
			attempts: [
				gridPhrase(1, [
					{
						expectation: 1,
						time: (clock += 0.1),
						readable: false,
						judged: null,
						placement: 'inside',
						offsetMs: -30
					},
					// Readable, but the range judges no content: the pitch was heard, nothing judged.
					{
						expectation: 1,
						time: (clock += 0.1),
						readable: true,
						judged: null,
						placement: null,
						offsetMs: null
					},
					heard(1, 67, true, null, null)
				])
			]
		});
		expect(lines[0].phrasePassages?.[0].attacks).toEqual([
			{
				change: 1,
				symbol: 'G7',
				readable: false,
				midi: null,
				admitted: null,
				placement: 'inside',
				offsetMs: -30
			},
			{
				change: 1,
				symbol: 'G7',
				readable: true,
				midi: null,
				admitted: null,
				placement: null,
				offsetMs: null
			},
			{
				change: 1,
				symbol: 'G7',
				readable: true,
				midi: 67,
				admitted: true,
				placement: null,
				offsetMs: null
			}
		]);
	});

	it('tells the ranges the conserved plan knows, so a silent range between two others shows', () => {
		const lines = summarizePlayed({
			executions: [],
			attempts: [
				gridPhrase(1, [heard(0, 65, true, 'inside', 0), heard(2, 71, false, 'outside', null)], {
					plan: planOf(3)
				})
			]
		});
		const detail = lines[0].phrasePassages?.[0];
		expect(detail?.ranges).toEqual([
			{ change: 0, symbol: 'Dm7' },
			{ change: 1, symbol: 'G7' },
			{ change: 2, symbol: 'Dm7' }
		]);
		// The middle range has no attack: the screen tells it silent, between the two others.
		expect(detail?.attacks.map((attack) => attack.change)).toEqual([0, 2]);
	});

	it('invents no range when the plan is absent or unreadable', () => {
		for (const plan of [
			null,
			{},
			{ expectations: 'no' },
			{ expectations: [{ at: null, span: 'point' }] }
		]) {
			const lines = summarizePlayed({
				executions: [],
				attempts: [gridPhrase(1, [heard(0, 65, true, 'inside', 0)], { plan })]
			});
			expect(lines[0].phrasePassages?.[0].ranges).toBeUndefined();
			expect(lines[0].phrasePassages?.[0].attacks).toHaveLength(1);
		}
	});

	it('keeps the symbol conserved at play time when the grid is gone', () => {
		const lines = summarizePlayed({
			executions: [],
			attempts: [
				gridPhrase(1, [heard(0, 65, true, 'inside', 0)], {
					items: [{ grid: 'gone', index: 0, symbol: 'Dm7' }]
				})
			]
		});
		expect(lines[0].phrasePassages?.[0].attacks[0].symbol).toBe('Dm7');
	});

	it('keeps Dm7 when the grid has become G7 under the same id', () => {
		// The imported file was replaced under the same name: the grid now reads G7 at rank 0.
		registerGrid(
			gridFromJson({
				id: 'shifted',
				title: 'Shifted',
				beatsPerBar: 4,
				bars: 1,
				chords: [{ bar: 1, beat: 1, symbol: 'G7' }]
			}),
			'test'
		);
		expect(gridChanges(gridById('shifted'))[0].symbol).toBe('G7');
		const lines = summarizePlayed({
			executions: [],
			attempts: [
				gridPhrase(1, [heard(0, 65, true, 'inside', 0)], {
					items: [{ grid: 'shifted', index: 0, symbol: 'Dm7' }],
					plan: planOf(1)
				})
			]
		});
		const detail = lines[0].phrasePassages?.[0];
		expect(detail?.attacks[0].symbol).toBe('Dm7');
		expect(detail?.ranges?.[0].symbol).toBe('Dm7');
	});

	it('shows the rank without inventing when no symbol was conserved', () => {
		const lines = summarizePlayed({
			executions: [],
			attempts: [
				// An attempt recorded before the symbols were conserved: the grid reads Dm7 today,
				// but nothing tells what was played.
				gridPhrase(1, [heard(0, 65, true, 'inside', 0)], {
					items: [{ grid: 'iohefy-a', index: 0 }]
				}),
				// An old attempt that keeps no passage data, on an exercise of its own.
				gridPhrase(2, [heard(0, 65, true, 'inside', 0)], {
					data: null,
					exerciseId: 'old-phrase'
				}),
				// An exercise no file defines, its symbol conserved.
				gridPhrase(3, [heard(2, 71, false, 'outside', null)], { exerciseId: 'gone-exercise' })
			]
		});
		expect(lines).toHaveLength(3);
		const [jam, old, gone] = lines;
		expect(jam.phrasePassages?.[0].attacks[0].symbol).toBeNull();
		expect(old.exerciseId).toBe('old-phrase');
		expect(old.phrasePassages?.[0].attacks[0].symbol).toBeNull();
		expect(gone.exerciseId).toBe('gone-exercise');
		expect(gone.phrasePassages?.[0].attacks[0]).toEqual({
			change: 2,
			symbol: 'Dm7',
			readable: true,
			midi: 71,
			admitted: false,
			placement: 'outside',
			offsetMs: null
		});
	});

	it('tells no detail on a line without a phrase round, and a silent passage its empty list', () => {
		const lines = summarizePlayed({
			executions: [],
			attempts: [gridPhrase(1, [])]
		});
		expect(lines[0].phrasePassages).toEqual([{ passage: 's:0', attacks: [] }]);
		expect(lines[0].phrase).toEqual({ attacks: 0, readable: 0, admitted: 0, placed: 0 });
	});
});
