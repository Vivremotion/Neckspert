import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '$lib/domain/types';
import { createDatabase, type NeckspertDb } from './db';
import { DexieAttemptRepository } from './DexieAttemptRepository';
import { DexieBackup } from './DexieBackup';
import { DexieCardStateRepository } from './DexieCardStateRepository';
import { DexieDefinitionFileRepository } from './DexieDefinitionFileRepository';
import { DexieLevelStateRepository } from './DexieLevelStateRepository';
import { DexieSessionRepository } from './DexieSessionRepository';
import { DexieSettingsRepository } from './DexieSettingsRepository';
import {
	makeAttempt,
	makeBackup,
	makeBackupV2,
	makeBackupV5,
	makeBackupV6,
	makeCard,
	makeCardV5,
	makeAttemptV12,
	makeBackupV8,
	makeLevelState,
	makeProgressionV6,
	makeSession
} from './testing/fixtures';
import v3Export from './fixtures/backup-v3.json';
import { validateBackup } from './validateBackup';
import { cardToV13 } from './migrations/v13';

const LATENCY = { note: { ms: 42, provenance: 'player' as const } };

/**
 * Two cards, three attempts (one in a scope), two sessions, two changed settings, two level
 * states.
 */
async function seed(db: NeckspertDb): Promise<void> {
	await new DexieSettingsRepository(db).update({ locale: 'en', latency: LATENCY });
	const levels = new DexieLevelStateRepository(db);
	await levels.put(makeLevelState());
	await levels.put(
		makeLevelState({ exerciseId: 'grid-in-direction', scope: 'iohefy-a', level: 2 })
	);
	await new DexieCardStateRepository(db).putMany([
		makeCard(),
		makeCard({ skill: 'identify-note' })
	]);
	const attempts = new DexieAttemptRepository(db);
	await attempts.add(
		makeAttempt({
			promptedAt: 3000,
			verdict: { relation: 'beat', version: 1, value: 'late' },
			reactionMs: 1800
		})
	);
	await attempts.add(makeAttempt({ promptedAt: 1000, scope: 'iohefy-a' }));
	await attempts.add(
		makeAttempt({
			skill: 'identify-note',
			promptedAt: 2000,
			data: { item: { string: 5, fret: 8 }, answer: { pitch: 'E' }, confusion: null },
			correct: false,
			success: false,
			verdict: { relation: 'free', version: 1, value: 'wrong' }
		})
	);
	const sessions = new DexieSessionRepository(db);
	await sessions.put(
		makeSession({
			id: 's2',
			startedAt: 2500,
			endedAt: null,
			executions: [{ exerciseId: 'locate-note-string', tempoBpm: 96 }]
		})
	);
	await sessions.put(makeSession({ id: 's1', startedAt: 500 }));
}

describe('DexieBackup', () => {
	let db: NeckspertDb;

	beforeEach(() => {
		db = createDatabase(crypto.randomUUID());
	});

	describe('exportAll', () => {
		it('exports every table with the app header', async () => {
			await seed(db);
			const file = await new DexieBackup(db, () => 123).exportAll();
			expect(file.app).toBe('neckspert-play');
			expect(file.version).toBe(10);
			expect(file.exportedAt).toBe(123);
			expect(file.settings).toEqual({ ...DEFAULT_SETTINGS, locale: 'en', latency: LATENCY });
			expect(file.levelStates).toHaveLength(2);
			expect(file.cards.map((card) => card.key).sort()).toEqual([
				'identify-note:5:8',
				'locate-note-string:2:F'
			]);
			expect(file.attempts.map((attempt) => attempt.promptedAt)).toEqual([1000, 2000, 3000]);
			expect(file.attempts.every((attempt) => typeof attempt.id === 'number')).toBe(true);
			expect(file.sessions.map((session) => session.id)).toEqual(['s1', 's2']);
		});

		it('exports an empty database with the default settings', async () => {
			expect(await new DexieBackup(db, () => 5).exportAll()).toEqual({
				app: 'neckspert-play',
				version: 10,
				exportedAt: 5,
				settings: DEFAULT_SETTINGS,
				cards: [],
				attempts: [],
				sessions: [],
				levelStates: [],
				definitionFiles: []
			});
		});

		it('exports the imported definition files by name', async () => {
			const files = new DexieDefinitionFileRepository(db);
			await files.put({ name: 'triads.json', text: '{}', importedAt: 2 });
			await files.put({ name: 'blues.json', text: '{ }', importedAt: 1 });
			const file = await new DexieBackup(db, () => 5).exportAll();
			expect(file.definitionFiles).toEqual([
				{ name: 'blues.json', text: '{ }', importedAt: 1 },
				{ name: 'triads.json', text: '{}', importedAt: 2 }
			]);
			expect(validateBackup(JSON.parse(JSON.stringify(file)))).toEqual(file);
		});

		it('exports version 10 without progressions, attempts with their scope', async () => {
			await seed(db);
			const file = await new DexieBackup(db, () => 123).exportAll();
			expect(file.version).toBe(10);
			expect(file).not.toHaveProperty('progressions');
			expect(file.attempts.map((attempt) => attempt.scope)).toEqual([
				'iohefy-a',
				undefined,
				undefined
			]);
			expect(file.sessions.map((session) => session.executions)).toEqual([
				makeSession().executions,
				[{ exerciseId: 'locate-note-string', tempoBpm: 96 }]
			]);
			expect(file.settings).not.toHaveProperty('tempoBpm');
		});

		it('stamps the current time by default', async () => {
			const before = Date.now();
			const file = await new DexieBackup(db).exportAll();
			expect(file.exportedAt).toBeGreaterThanOrEqual(before);
			expect(file.exportedAt).toBeLessThanOrEqual(Date.now());
		});

		it('produces a file that passes validation after JSON', async () => {
			await seed(db);
			const file = await new DexieBackup(db, () => 123).exportAll();
			expect(validateBackup(JSON.parse(JSON.stringify(file)))).toEqual(file);
		});
	});

	describe('importAll', () => {
		it('replaces all stored data with the file', async () => {
			await seed(db);
			const file = makeBackup({
				settings: { ...DEFAULT_SETTINGS, locale: 'en' },
				sessions: [makeSession({ id: 'imported' })]
			});

			await new DexieBackup(db).importAll(file);

			expect(await new DexieSettingsRepository(db).get()).toEqual(file.settings);
			expect(await new DexieCardStateRepository(db).all()).toEqual(file.cards);
			expect(await new DexieAttemptRepository(db).all()).toEqual(file.attempts);
			expect(await new DexieSessionRepository(db).list()).toEqual(file.sessions);
			expect(await new DexieLevelStateRepository(db).all()).toEqual([]);
		});

		it('imports again an export of progress no file defines, every row as written', async () => {
			// A removed definition file leaves its progress stored: its export must import again.
			await seed(db);
			await new DexieCardStateRepository(db).putMany([
				makeCard({ key: 'gone-skill:x', skill: 'gone-skill', item: { x: 1 } })
			]);
			await new DexieAttemptRepository(db).add(
				makeAttempt({
					sessionId: 'gone',
					exerciseId: 'gone-exercise',
					skill: 'gone-skill',
					cardKey: 'gone-skill:x',
					data: { item: { x: 1 }, answer: null, confusion: null }
				})
			);
			await new DexieLevelStateRepository(db).put(
				makeLevelState({ exerciseId: 'gone-exercise', item: 'x' })
			);
			const sessions = new DexieSessionRepository(db);
			await sessions.put(
				makeSession({
					id: 'gone',
					routine: undefined,
					exercise: 'gone-exercise',
					levelReached: 1,
					executions: [{ exerciseId: 'gone-exercise', tempoBpm: 80 }]
				})
			);
			await sessions.put(makeSession({ id: 'gone-routine', routine: 'gone-routine' }));
			const exported = await new DexieBackup(db, () => 5).exportAll();
			// Into a fresh database, so that an import writing nothing would fail.
			const fresh = createDatabase(`fresh-${crypto.randomUUID()}`);
			const backup = new DexieBackup(fresh, () => 5);
			await backup.importAll(JSON.parse(JSON.stringify(exported)));
			expect(await backup.exportAll()).toEqual(exported);
			expect(exported.attempts.map((attempt) => attempt.skill)).toContain('gone-skill');
			fresh.close();
		});

		it("replaces the stored definition files with the file's", async () => {
			const files = new DexieDefinitionFileRepository(db);
			await files.put({ name: 'old.json', text: 'x', importedAt: 1 });
			const imported = { name: 'triads.json', text: '{}', importedAt: 2 };
			await new DexieBackup(db).importAll(makeBackup({ definitionFiles: [imported] }));
			expect(await files.all()).toEqual([imported]);
		});

		it('keeps the level an exercise session ended on through an export and an import', async () => {
			const held = makeSession({
				id: 'rhythm',
				routine: undefined,
				exercise: 'rhythm-offbeats',
				levelReached: 2
			});
			await new DexieSessionRepository(db).put(held);
			const file = JSON.parse(JSON.stringify(await new DexieBackup(db).exportAll()));
			expect(file.sessions[0].levelReached).toBe(2);

			await db.sessions.clear();
			await new DexieBackup(db).importAll(file);
			expect(await new DexieSessionRepository(db).get('rhythm')).toEqual(held);
		});

		it('keeps every setting but the input device, which belongs to the exporting browser', async () => {
			const file = makeBackup({
				settings: { ...DEFAULT_SETTINGS, locale: 'en', inputDeviceId: 'usb-elsewhere' }
			});
			await new DexieBackup(db).importAll(file);
			const settings = await new DexieSettingsRepository(db).get();
			expect(settings).toMatchObject({ locale: 'en', inputDeviceId: null });
		});

		it('imports an old export with a one-beat triad card at the top of its ladder, its lead gone', async () => {
			const key = 'D|maj|3:5,2:1,1:3';
			const card = makeCardV5({
				key: `triad-anchor:${key}`,
				mechanic: 'triad-anchor',
				item: { voicingKey: key },
				leadBeats: 1
			});

			await new DexieBackup(db).importAll(makeBackupV5({ cards: [card] }));

			const { leadBeats: _lead, ...withoutLead } = card;
			expect(await new DexieCardStateRepository(db).all()).toEqual([cardToV13(withoutLead)]);
			expect(
				await new DexieLevelStateRepository(db).get({
					exerciseId: 'chord-anchor',
					scope: '',
					item: key
				})
			).toMatchObject({ level: 2, successes: 0, failures: 0 });
		});

		it('imports a version 8 file whose link attempt names no shape, and its export again', async () => {
			// Version 13 keeps the rest of its old key, which the set of placed voicings cannot read.
			const link = { rule: 'link', element: 'link:D|maj:3,2,1', index: 1 };
			const attempt = makeAttemptV12({
				id: 1,
				exerciseId: 'gesture-link',
				mechanic: 'chord-grid',
				cardKey: 'chord-grid:link:D|maj:3,2,1#1',
				data: { item: link, answer: null, confusion: null }
			});
			await new DexieBackup(db).importAll(makeBackupV8({ attempts: [attempt] }));
			const stored = await new DexieAttemptRepository(db).all();
			expect(stored).toMatchObject([
				{ skill: 'inversion-run', cardKey: 'inversion-run:link:D|maj:3,2,1#1' }
			]);

			const exported = JSON.parse(JSON.stringify(await new DexieBackup(db, () => 1).exportAll()));
			const again = createDatabase(crypto.randomUUID());
			await new DexieBackup(again).importAll(exported);
			expect(await new DexieAttemptRepository(again).all()).toEqual(stored);
			again.close();
		});

		it('rejects an invalid file and keeps the stored data', async () => {
			await seed(db);
			await expect(new DexieBackup(db).importAll({ app: 'other' })).rejects.toThrow(
				'Not a Neckspert Play backup'
			);
			expect(await db.attempts.count()).toBe(3);
			expect(await db.cards.count()).toBe(2);
			expect(await db.sessions.count()).toBe(2);
			expect(await db.levelStates.count()).toBe(2);
		});

		it('keeps the stored data when writing fails midway', async () => {
			await seed(db);
			const broken = makeBackup({
				attempts: [makeAttempt({ id: 1 }), makeAttempt({ id: 1, promptedAt: 2000 })]
			});

			await expect(new DexieBackup(db).importAll(broken)).rejects.toThrow();

			expect(await db.attempts.count()).toBe(3);
			expect(await db.cards.count()).toBe(2);
			expect((await new DexieSessionRepository(db).list()).map((s) => s.id)).toEqual(['s1', 's2']);
			expect((await new DexieSettingsRepository(db).get()).locale).toBe('en');
			expect(await db.levelStates.count()).toBe(2);
		});
	});

	it('round-trips through a fresh database', async () => {
		await seed(db);
		const first = await new DexieBackup(db, () => 1000).exportAll();

		const fresh = createDatabase(crypto.randomUUID());
		await new DexieBackup(fresh, () => 0).importAll(JSON.parse(JSON.stringify(first)));
		const second = await new DexieBackup(fresh, () => 2000).exportAll();

		expect(second.exportedAt).toBe(2000);
		expect({ ...second, exportedAt: first.exportedAt }).toEqual(first);
	});

	it('round-trips the diagnostics setting', async () => {
		await new DexieSettingsRepository(db).update({
			diagnostics: { enabled: true, budgetMb: 1000 }
		});
		const file = await new DexieBackup(db, () => 1000).exportAll();

		const fresh = createDatabase(crypto.randomUUID());
		await new DexieBackup(fresh, () => 0).importAll(JSON.parse(JSON.stringify(file)));
		expect((await new DexieSettingsRepository(fresh).get()).diagnostics).toEqual({
			enabled: true,
			budgetMb: 1000
		});
	});

	it('restores executions after an export and an import', async () => {
		await seed(db);
		const file = await new DexieBackup(db, () => 1000).exportAll();

		const fresh = createDatabase(crypto.randomUUID());
		await new DexieBackup(fresh).importAll(JSON.parse(JSON.stringify(file)));

		expect(await new DexieSessionRepository(fresh).list()).toEqual(
			await new DexieSessionRepository(db).list()
		);
		expect(
			(await new DexieSessionRepository(fresh).list()).map((session) => session.executions)
		).toEqual([makeSession().executions, [{ exerciseId: 'locate-note-string', tempoBpm: 96 }]]);
	});

	it('round-trips observations and latency, null, empty or listed', async () => {
		const observation = {
			atMs: 1200,
			sensor: 'note',
			fate: 'answer',
			correct: true,
			payload: { midi: 45 }
		} as const;
		const attempts = new DexieAttemptRepository(db);
		await attempts.add(makeAttempt({ promptedAt: 1000, observations: null }));
		await attempts.add(makeAttempt({ promptedAt: 2000, observations: [] }));
		await attempts.add(
			makeAttempt({
				promptedAt: 3000,
				observations: [
					observation,
					{ ...observation, fate: 'settled', correct: null, payload: null }
				]
			})
		);
		const sessions = new DexieSessionRepository(db);
		await sessions.put(makeSession({ id: 's1', latencyMs: null }));
		await sessions.put(makeSession({ id: 's2', startedAt: 2500, latencyMs: 12 }));
		const first = await new DexieBackup(db, () => 1000).exportAll();

		const fresh = createDatabase(crypto.randomUUID());
		await new DexieBackup(fresh, () => 0).importAll(JSON.parse(JSON.stringify(first)));

		expect(await new DexieAttemptRepository(fresh).all()).toEqual(first.attempts);
		expect(first.attempts.map((a) => a.observations?.length ?? null)).toEqual([null, 0, 2]);
		expect(await new DexieSessionRepository(fresh).list()).toEqual(first.sessions);
		expect(first.sessions.map((s) => s.latencyMs)).toEqual([null, 12]);
	});

	it('round-trips a chord observation, scores and decisions of every variant', async () => {
		const payload = {
			windowMs: 2000,
			decided: '2,3,2',
			variants: [
				{ id: 'default', decided: '2,3,2', scores: { '2,3,2': 0.61, '7,7,5': 0.2 } },
				{ id: 'strict', decided: null, scores: { '2,3,2': 0.41, '7,7,5': 0.2 } }
			]
		};
		const attempts = new DexieAttemptRepository(db);
		await attempts.add(
			makeAttempt({
				promptedAt: 1000,
				observations: [{ atMs: 40, sensor: 'chord', fate: 'answer', correct: true, payload }]
			})
		);
		const exported = await new DexieBackup(db, () => 1000).exportAll();

		const fresh = createDatabase(crypto.randomUUID());
		await new DexieBackup(fresh, () => 0).importAll(JSON.parse(JSON.stringify(exported)));

		const [restored] = await new DexieAttemptRepository(fresh).all();
		expect(restored.observations?.[0].payload).toEqual(payload);
	});

	it('round-trips a contested attempt and a triads session', async () => {
		const attempts = new DexieAttemptRepository(db);
		const id = await attempts.add(makeAttempt({ promptedAt: 1000 }));
		await attempts.setContested(id);
		await new DexieSessionRepository(db).put(makeSession({ routine: 'chords' }));
		const exported = await new DexieBackup(db, () => 1000).exportAll();

		const fresh = createDatabase(crypto.randomUUID());
		await new DexieBackup(fresh, () => 0).importAll(JSON.parse(JSON.stringify(exported)));

		expect((await new DexieAttemptRepository(fresh).all())[0].contested).toBe(true);
		expect((await new DexieSessionRepository(fresh).list())[0].routine).toBe('chords');
	});

	it('imports a version 2 file with no observations and no latency', async () => {
		await new DexieBackup(db).importAll(makeBackupV2());

		expect((await new DexieAttemptRepository(db).all()).map((a) => a.observations)).toEqual([null]);
		expect((await new DexieSessionRepository(db).list()).map((s) => s.latencyMs)).toEqual([null]);
	});

	it('imports a version 1 file through the conversion, at the time of the import', async () => {
		const v1 = {
			app: 'neckspert-play',
			version: 1,
			exportedAt: 5,
			settings: { locale: 'fr', tempoBpm: 104, calibrationOffsetMs: null, inputDeviceId: 'usb' },
			cards: [],
			attempts: [],
			sessions: []
		};
		await seed(db);

		await new DexieBackup(db, () => 777).importAll(v1);

		// Its tempo became a locate progression, which version 7 drops: locate plays at 80 bpm.
		expect(await db.levelStates.count()).toBe(0);
		expect(await new DexieBackup(db).exportAll()).not.toHaveProperty('progressions');
		expect(await db.settings.get('settings')).toEqual({
			id: 'settings',
			locale: 'fr',
			inputDeviceId: null,
			latency: {},
			clickBleed: false
		});
		expect(await db.cards.count()).toBe(0);
	});

	it("imports a version 6 file: a gesture progression becomes its scope's level", async () => {
		const file = makeBackupV6({
			progressions: [
				makeProgressionV6(),
				makeProgressionV6({
					exerciseId: 'gesture-climb',
					mechanic: 'chord-grid',
					scope: 'blues-f',
					tempoBpm: 110
				})
			],
			attempts: [{ ...makeAttemptV12({ id: 1 }), tempoScope: 'blues-f' }]
		});

		await new DexieBackup(db).importAll(JSON.parse(JSON.stringify(file)));

		expect(await new DexieLevelStateRepository(db).all()).toEqual([
			// Its tempo's level, 6, moved past the aid level the exercise had then (backup 10).
			makeLevelState({ exerciseId: 'grid-in-direction', scope: 'blues-f', level: 7, successes: 0 })
		]);
		expect(await new DexieAttemptRepository(db).all()).toEqual([
			makeAttempt({ id: 1, scope: 'blues-f' })
		]);
	});

	it('gives back the same level states after an export and an import', async () => {
		await seed(db);
		const file = await new DexieBackup(db, () => 1000).exportAll();

		const fresh = createDatabase(crypto.randomUUID());
		await new DexieBackup(fresh).importAll(JSON.parse(JSON.stringify(file)));

		const levels = new DexieLevelStateRepository(fresh);
		expect(await levels.all()).toEqual(await new DexieLevelStateRepository(db).all());
		expect(await levels.get({ exerciseId: 'rhythm-silent-bars', scope: '', item: '' })).toEqual(
			makeLevelState()
		);
	});

	it('imports the version 3 export of the application before version 4 and exports it as 10', async () => {
		const v3 = structuredClone(v3Export);
		await new DexieBackup(db, () => 0).importAll(v3);

		const exported = await new DexieBackup(db, () => 1000).exportAll();
		const expected = validateBackup(structuredClone(v3Export));
		expect(exported.version).toBe(10);
		// The database lists its cards by key: a skill's prefix sorts them apart from the file.
		const byKey = (cards: typeof exported.cards) =>
			[...cards].sort((x, y) => x.key.localeCompare(y.key));
		expect(exported.cards).toEqual(byKey(expected.cards));
		expect(exported.attempts).toEqual(expected.attempts);
		expect(exported.settings).toEqual({ ...expected.settings, inputDeviceId: null });
		// Its gesture tempos became exercise levels at backup 7 (♩ = 85: 1, ♩ = 95: 3), moved once
		// past the aid level by backup 10; its probes are kept as they were.
		expect(
			exported.levelStates
				.filter((state) => state.item === '')
				.map((state) => [state.exerciseId, state.scope, state.level])
				.sort()
		).toEqual([
			['grid-in-direction', 'iohefy-a', 4],
			['inversion-run', '', 2]
		]);
		expect(exported.levelStates.some((state) => 'resumeAfter' in state)).toBe(false);
		expect(exported.attempts.filter((attempt) => attempt.phase === 'probe')).toHaveLength(
			v3Export.attempts.filter((attempt) => attempt.phase === 'probe').length
		);
		expect(validateBackup(JSON.parse(JSON.stringify(exported)))).toEqual(exported);
	});

	describe('DexieBackup, a descriptive attempt', () => {
		it('exports and imports again a null success with its phrase report', async () => {
			const report = {
				attacks: [
					{
						expectation: 0,
						time: 0.1,
						readable: true,
						judged: { correct: true, answer: { midi: 65 }, confusion: null },
						placement: 'inside',
						offsetMs: 0
					}
				]
			};
			const plan = {
				expectations: [{}],
				length: '1',
				startAudioS: 0,
				tempo: { bpm: 100, unit: '1/4', at: '0' },
				policy: {},
				mutedBars: []
			};
			await new DexieAttemptRepository(db).add(
				makeAttempt({
					success: null,
					correct: null,
					reactionMs: null,
					timingOffsetMs: null,
					verdict: { relation: 'phrase', version: 1, value: report },
					plan
				})
			);
			const file = await new DexieBackup(db).exportAll();
			expect(() => validateBackup(JSON.parse(JSON.stringify(file)))).not.toThrow();
			await new DexieBackup(db).importAll(JSON.parse(JSON.stringify(file)));
			const [stored] = await new DexieAttemptRepository(db).all();
			expect(stored.success).toBeNull();
			expect(stored.verdict).toEqual({ relation: 'phrase', version: 1, value: report });
		});
	});
});
