import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CATALOG_FILES } from '$lib/composition/catalogFiles';
import { loadDefinitions } from '$lib/composition/definitions';
import { allExercises } from '$lib/domain/exercise/registry';
import { hasSkill } from '$lib/domain/skill/registry';
import { ARPEGGIO_EXERCISE } from '$lib/testing/arpeggioExercise';
import { FakeLoadMark, InMemoryDefinitionFileRepository } from '$lib/testing/fakes';
import { phraseFile } from '$lib/testing/phraseDefinition';
import { TEST_PLACED_VOICING_SKILL } from '$lib/testing/testSkills';
import { createDefinitionsService } from './service';

/** The public arpeggio exercise as a definition file writes it, under `id`. */
function arpeggioJson(id: string): Record<string, unknown> {
	const { figures: _figures, ...rest } = ARPEGGIO_EXERCISE;
	return {
		...JSON.parse(JSON.stringify(rest)),
		id,
		figures: [
			{ id: 'quarters', lilypond: 'c4 c c c' },
			{ id: 'eighths', lilypond: 'c8 c c c c c c c' }
		]
	};
}

/** A definition file of the arpeggio exercises `ids`, with the skill they practise as `skill`. */
function file(ids: readonly string[], skill = TEST_PLACED_VOICING_SKILL.id): string {
	return JSON.stringify({
		format: 0,
		skills: [{ ...TEST_PLACED_VOICING_SKILL, id: skill }],
		exercises: ids.map((id) => ({ ...arpeggioJson(id), practices: skill }))
	});
}

const exerciseIds = () => allExercises().map((exercise) => exercise.id);

function setup(files = new InMemoryDefinitionFileRepository(), mark = new FakeLoadMark()) {
	let time = 100;
	const all = vi.spyOn(files, 'all');
	/** Whether the mark was set at each load, in order. */
	const marked: boolean[] = [];
	const service = createDefinitionsService({
		files,
		load: (imported) => {
			marked.push(mark.isSet());
			return loadDefinitions({ catalog: CATALOG_FILES, imported });
		},
		now: () => time++,
		mark
	});
	return { service, files, all, mark, marked };
}

/** The refusal of a start whose last load of the imported files never finished. */
const UNFINISHED = {
	file: 'imported files',
	kind: 'file',
	id: null,
	reason:
		'the last load of the imported files did not finish: they are not loaded this time. Remove the file added last if this happens again'
};

beforeEach(() => {
	vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
	vi.restoreAllMocks();
	loadDefinitions({ catalog: CATALOG_FILES });
});

describe('createDefinitionsService', () => {
	it('loads the stored files once, however often ready() is asked', async () => {
		const files = new InMemoryDefinitionFileRepository();
		await files.put({ name: 'a.json', text: file(['stored-arpeggio']), importedAt: 1 });
		const { service, all } = setup(files);

		await service.ready();
		await service.ready();

		expect(all).toHaveBeenCalledTimes(1);
		expect(exerciseIds()).toContain('stored-arpeggio');
		expect(await service.files()).toEqual([
			{
				name: 'a.json',
				importedAt: 1,
				skills: [TEST_PLACED_VOICING_SKILL.id],
				grids: [],
				exercises: ['stored-arpeggio'],
				routines: [],
				refusals: []
			}
		]);
		expect(service.refusals()).toEqual([]);
	});

	it('stores what it imports, reloads, and tells each file what it gave', async () => {
		const { service, files } = setup();
		await service.ready();

		const tooLong = 'x'.repeat(1_000_001);
		const result = await service.import([
			{ name: 'a.json', text: file(['first-arpeggio', 'first-arpeggio']) },
			{ name: 'long.json', text: tooLong }
		]);

		expect(result.refused).toEqual([
			{
				file: 'long.json',
				kind: 'file',
				id: null,
				reason: 'the file is longer than 1000000 characters'
			}
		]);
		expect(result.stored).toHaveLength(1);
		expect(result.stored[0]).toMatchObject({
			name: 'a.json',
			skills: [TEST_PLACED_VOICING_SKILL.id],
			exercises: ['first-arpeggio']
		});
		expect(result.stored[0].refusals).toHaveLength(1);
		expect(result.stored[0].refusals[0]).toMatchObject({
			file: 'a.json',
			kind: 'exercise',
			id: 'first-arpeggio'
		});
		expect((await files.all()).map((stored) => stored.name)).toEqual(['a.json']);
		expect(exerciseIds()).toContain('first-arpeggio');
		expect(service.refusals()).toEqual(result.stored[0].refusals);
	});

	it('tells the routines a file defines, and those it refuses', async () => {
		const { service } = setup();
		const routine = (id: string, exercises: string[]) => ({
			id,
			title: { fr: id, en: id },
			exercises
		});
		const { stored } = await service.import([
			{
				name: 'r.json',
				text: JSON.stringify({
					format: 0,
					routines: [routine('my-notes', ['identify-note']), routine('nothing', ['nowhere'])]
				})
			}
		]);
		expect(stored[0]).toMatchObject({
			name: 'r.json',
			skills: [],
			grids: [],
			exercises: [],
			routines: ['my-notes']
		});
		expect(stored[0].refusals).toEqual([
			{
				file: 'r.json',
				kind: 'routine',
				id: 'nothing',
				reason: 'exercises[0]: no file defines the exercise "nowhere"'
			}
		]);
	});

	it('keeps the last of two files of one name in one import', async () => {
		const { service, files } = setup();
		await service.import([
			{ name: 'a.json', text: file(['early-arpeggio']) },
			{ name: 'a.json', text: file(['late-arpeggio']) }
		]);
		expect(await files.all()).toHaveLength(1);
		expect(exerciseIds()).toContain('late-arpeggio');
		expect(exerciseIds()).not.toContain('early-arpeggio');
	});

	it('forgets an exercise a file imported again no longer writes', async () => {
		const { service } = setup();
		await service.import([{ name: 'a.json', text: file(['kept-arpeggio', 'dropped-arpeggio']) }]);
		expect(exerciseIds()).toContain('dropped-arpeggio');

		const { stored } = await service.import([{ name: 'a.json', text: file(['kept-arpeggio']) }]);

		expect(stored[0].exercises).toEqual(['kept-arpeggio']);
		expect(exerciseIds()).toContain('kept-arpeggio');
		expect(exerciseIds()).not.toContain('dropped-arpeggio');
	});

	it("removes a file's objects and keeps another file's", async () => {
		const { service } = setup();
		await service.import([
			{ name: 'a.json', text: file(['a-arpeggio'], 'skill-a') },
			{ name: 'b.json', text: file(['b-arpeggio'], 'skill-b') }
		]);

		await service.remove('a.json');

		expect(exerciseIds()).not.toContain('a-arpeggio');
		expect(hasSkill('skill-a')).toBe(false);
		expect(exerciseIds()).toContain('b-arpeggio');
		expect((await service.files()).map((stored) => stored.name)).toEqual(['b.json']);
	});

	it('reads the table again on reload, after a direct write', async () => {
		const { service, files } = setup();
		await service.ready();
		await files.put({ name: 'b.json', text: file(['backup-arpeggio']), importedAt: 7 });
		expect(exerciseIds()).not.toContain('backup-arpeggio');

		await service.reload();

		expect(exerciseIds()).toContain('backup-arpeggio');
		expect((await service.files()).map((stored) => stored.name)).toEqual(['b.json']);
	});

	it('starts with an unreadable stored file, listed with its refusal', async () => {
		const catalogIds = exerciseIds();
		const files = new InMemoryDefinitionFileRepository();
		await files.put({ name: 'broken.json', text: '{ not json', importedAt: 3 });
		const { service } = setup(files);

		await expect(service.ready()).resolves.toBeUndefined();

		const [broken] = await service.files();
		expect(broken).toMatchObject({
			name: 'broken.json',
			importedAt: 3,
			skills: [],
			grids: [],
			exercises: [],
			routines: []
		});
		expect(broken.refusals).toHaveLength(1);
		expect(broken.refusals[0]).toMatchObject({ file: 'broken.json', kind: 'file', id: null });
		expect(service.refusals()).toEqual(broken.refusals);
		expect(exerciseIds()).toEqual(catalogIds);
	});

	it('runs on the catalog alone when the table cannot be read, until a reload reads it', async () => {
		const files = new InMemoryDefinitionFileRepository();
		await files.put({ name: 'a.json', text: file(['hidden-arpeggio']), importedAt: 1 });
		const { service, all } = setup(files);
		all.mockRejectedValueOnce(new Error('blocked'));

		await expect(service.ready()).resolves.toBeUndefined();

		expect(service.refusals()).toEqual([
			{
				file: 'imported files',
				kind: 'file',
				id: null,
				reason: 'the imported files could not be read: blocked'
			}
		]);
		expect(await service.files()).toEqual([]);
		expect(exerciseIds()).not.toContain('hidden-arpeggio');
		expect(exerciseIds().length).toBeGreaterThan(0);

		await service.reload();

		expect(service.refusals()).toEqual([]);
		expect(exerciseIds()).toContain('hidden-arpeggio');
	});

	it("gives the catalog's refusals only when asked", async () => {
		const catalogRefusal = {
			file: '/catalog/x.json',
			kind: 'file' as const,
			id: null,
			reason: 'unreadable'
		};
		const files = new InMemoryDefinitionFileRepository();
		await files.put({ name: 'broken.json', text: '{ not json', importedAt: 1 });
		const service = createDefinitionsService({
			files,
			load: (imported) => {
				const loaded = loadDefinitions({ catalog: CATALOG_FILES, imported });
				return { ...loaded, catalog: { ...loaded.catalog, refusals: [catalogRefusal] } };
			},
			now: () => 1,
			mark: new FakeLoadMark()
		});
		await service.ready();

		const imported = service.refusals();
		expect(imported.map((refusal) => refusal.file)).toEqual(['broken.json']);
		expect(service.refusals({ catalog: true })).toEqual([catalogRefusal, ...imported]);
	});

	it('keeps the registries matching the table when storing a file fails', async () => {
		const files = new InMemoryDefinitionFileRepository();
		const put = files.put.bind(files);
		let puts = 0;
		vi.spyOn(files, 'put').mockImplementation(async (file) => {
			if (++puts === 2) throw new Error('quota');
			await put(file);
		});
		const { service } = setup(files);

		await expect(
			service.import([
				{ name: 'a.json', text: file(['stored-arpeggio'], 'skill-a') },
				{ name: 'b.json', text: file(['lost-arpeggio'], 'skill-b') }
			])
		).rejects.toThrow('quota');

		expect(exerciseIds()).toContain('stored-arpeggio');
		expect(exerciseIds()).not.toContain('lost-arpeggio');
		expect((await service.files()).map((stored) => stored.name)).toEqual(['a.json']);
	});

	it('keeps the registries matching the table when removing a file fails', async () => {
		const { service, files } = setup();
		await service.import([{ name: 'a.json', text: file(['kept-arpeggio']) }]);
		await files.put({ name: 'b.json', text: file(['written-arpeggio'], 'skill-b'), importedAt: 2 });
		vi.spyOn(files, 'delete').mockRejectedValueOnce(new Error('blocked'));

		await expect(service.remove('a.json')).rejects.toThrow('blocked');

		expect(exerciseIds()).toContain('kept-arpeggio');
		expect(exerciseIds()).toContain('written-arpeggio');
	});

	it('runs its operations in the order asked, a failed one not stopping the next', async () => {
		const files = new InMemoryDefinitionFileRepository();
		const put = files.put.bind(files);
		const { service } = setup(files);
		await service.ready();
		// Storing takes long: a removal asked meanwhile must wait for it.
		vi.spyOn(files, 'put').mockImplementation(async (stored) => {
			await new Promise((resolve) => setTimeout(resolve, 20));
			await put(stored);
		});
		vi.spyOn(files, 'delete').mockRejectedValueOnce(new Error('blocked'));

		const imported = service.import([{ name: 'a.json', text: file(['raced-arpeggio']) }]);
		const failed = service.remove('a.json');
		const removed = service.remove('a.json');
		await imported;
		await expect(failed).rejects.toThrow('blocked');
		await removed;

		expect(await files.all()).toEqual([]);
		expect(await service.files()).toEqual([]);
		expect(exerciseIds()).not.toContain('raced-arpeggio');
	});

	it('sets the mark around every load of the imported files and clears it once the load returned', async () => {
		const files = new InMemoryDefinitionFileRepository();
		await files.put({ name: 'a.json', text: file(['marked-arpeggio']), importedAt: 1 });
		const { service, mark, marked } = setup(files);

		await service.ready();
		await service.import([{ name: 'b.json', text: file(['other-arpeggio'], 'skill-b') }]);
		await service.remove('b.json');
		await service.reload();

		expect(marked).toEqual([true, true, true, true]);
		expect(mark.isSet()).toBe(false);
		expect(mark.history).toEqual(['set', 'clear', 'set', 'clear', 'set', 'clear', 'set', 'clear']);
	});

	it('starts on the catalog alone when the last load never finished, and says so', async () => {
		const catalogIds = exerciseIds();
		const files = new InMemoryDefinitionFileRepository();
		await files.put({ name: 'slow.json', text: file(['slow-arpeggio']), importedAt: 4 });
		const { service, mark, marked } = setup(files, new FakeLoadMark(true));

		await expect(service.ready()).resolves.toBeUndefined();

		expect(exerciseIds()).toEqual(catalogIds);
		expect(marked).toEqual([false]);
		expect(mark.isSet()).toBe(false);
		expect(service.refusals()).toEqual([UNFINISHED]);
		expect(await service.files()).toEqual([
			{
				name: 'slow.json',
				importedAt: 4,
				skills: [],
				grids: [],
				exercises: [],
				routines: [],
				refusals: []
			}
		]);

		await service.remove('slow.json');

		expect(service.refusals()).toEqual([]);
		expect(await service.files()).toEqual([]);
		expect(mark.history).toEqual(['clear', 'set', 'clear']);
	});

	it('loads the files again at the next import or reload after a start without them', async () => {
		const files = new InMemoryDefinitionFileRepository();
		await files.put({ name: 'slow.json', text: file(['slow-arpeggio']), importedAt: 4 });
		const { service } = setup(files, new FakeLoadMark(true));
		await service.ready();
		expect(service.refusals()).toEqual([UNFINISHED]);

		await service.reload();

		expect(service.refusals()).toEqual([]);
		expect(exerciseIds()).toContain('slow-arpeggio');
	});

	it('loads the files at an import asked before ready(), whatever the mark', async () => {
		const files = new InMemoryDefinitionFileRepository();
		await files.put({ name: 'slow.json', text: file(['slow-arpeggio']), importedAt: 4 });
		const { service } = setup(files, new FakeLoadMark(true));
		await service.import([{ name: 'b.json', text: file(['b-arpeggio'], 'skill-b') }]);
		await service.ready();
		expect(service.refusals()).toEqual([]);
		expect(exerciseIds()).toContain('slow-arpeggio');
	});

	it('loads once per operation', async () => {
		const { service, marked } = setup();
		await service.ready();
		expect(marked).toHaveLength(1);
		await service.import([{ name: 'a.json', text: file(['once-arpeggio']) }]);
		expect(marked).toHaveLength(2);
		await service.remove('a.json');
		expect(marked).toHaveLength(3);
		await service.reload();
		expect(marked).toHaveLength(4);
	});

	it('loads once for an import asked before ready()', async () => {
		const { service, marked, all } = setup();
		await service.import([{ name: 'a.json', text: file(['first-op-arpeggio']) }]);
		await service.ready();
		expect(marked).toHaveLength(1);
		expect(all).toHaveBeenCalledTimes(1);
		expect(exerciseIds()).toContain('first-op-arpeggio');
	});
});

describe('a continuous phrase file', () => {
	it('validates later passage variants at the last manual level', () => {
		const file = JSON.parse(phraseFile({ material: [['D'], ['G']] }));
		const exercise = file.exercises[0];
		exercise.passages.each = { size: [1, 2] };
		exercise.passages.members.take = { param: 'size' };
		exercise.levels[1].params['materials.test-ii-v'] = [['D']];
		const loaded = loadDefinitions({
			catalog: CATALOG_FILES,
			imported: { 'variant.json': JSON.stringify(file) }
		});
		expect(loaded.imported.refusals[0]?.reason).toMatch(/level 2.*materials/);
	});
	it('rejects a large product before expanding continuous variants', () => {
		const file = JSON.parse(phraseFile());
		file.exercises[0].passages.each = Object.fromEntries(
			['a', 'b', 'c'].map((k) => [k, Array.from({ length: 64 }, (_, i) => i + 1)])
		);
		const loaded = loadDefinitions({
			catalog: CATALOG_FILES,
			imported: { 'huge.json': JSON.stringify(file) }
		});
		expect(loaded.imported.refusals[0]?.reason).toMatch(/passages.each.*combinations/);
	});
	it.each(['sensor', 'level'])('refuses an unplayable phrase at import: %s', (failure) => {
		const file = JSON.parse(phraseFile({ material: [['D'], ['G']] }));
		const exercise = file.exercises[0];
		if (failure === 'sensor') exercise.round.expectations[0].sensor = 'attack';
		else exercise.levels[1].params['materials.test-ii-v'] = [['D']];
		const loaded = loadDefinitions({
			catalog: CATALOG_FILES,
			imported: { 'bad.json': JSON.stringify(file) }
		});
		expect(loaded.imported.refusals[0]?.reason).toMatch(
			failure === 'sensor' ? /sensor/ : /level 2.*materials/
		);
		expect(exerciseIds()).not.toContain('test-phrase');
	});

	afterEach(() => {
		loadDefinitions({ catalog: CATALOG_FILES });
	});

	it('imports a continuous phrase definition unknown to the catalog, without refusal', () => {
		const loaded = loadDefinitions({
			catalog: CATALOG_FILES,
			imported: { 'phrases.json': phraseFile() }
		});
		expect(loaded.imported.refusals).toEqual([]);
		expect(loaded.catalog.refusals).toEqual([]);
		expect(exerciseIds()).toContain('test-phrase');
	});

	it('refuses the file when the exercise asks an automatic progression on the descriptive verdict', () => {
		const file = JSON.parse(phraseFile()) as { exercises: Record<string, unknown>[] };
		file.exercises[0]['progression'] = 'automatic';
		const loaded = loadDefinitions({
			catalog: CATALOG_FILES,
			imported: { 'phrases.json': JSON.stringify(file) }
		});
		expect(loaded.imported.refusals).toHaveLength(1);
		expect(loaded.imported.refusals[0]).toMatchObject({ kind: 'exercise', id: 'test-phrase' });
		expect(exerciseIds()).not.toContain('test-phrase');
	});
});
