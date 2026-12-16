/**
 * Les jumelles et le rapport d'écart : pour chaque prise réelle du corpus, une jumelle
 * synthétisée — mêmes voicings, mêmes événements attendus, même combinaison, accords
 * reconstruits par superposition depuis la matrice de notes seules de la même session
 * (`synthetize.ts`). L'expérience jumelle rejoue le harnais sur corpus + jumelles, puis
 * `--gap` mesure l'écart TAR/FAR entre prise et jumelle depuis le `scores.csv` du harnais :
 *
 *   | Écart jumeaux | Conclusion (spec 2026-12-16-corpus-synthetique) |
 *   | < 2 points    | la synthèse est validée comme instrument de mesure |
 *   | 2–5 points    | utilisable ; chaque résultat se rapporte avec sa barre d'erreur |
 *   | > 5 points    | diagnostic seulement — et l'écart dit où le modèle physique manque |
 *
 * Usage (the extensionless hook, as the harness CLI's own usage line runs it):
 *   node --experimental-transform-types --import ./scripts/corpus/register-extensionless.mjs \
 *     scripts/corpus/jumelles.ts <corpusDir> <matrixDir> <outDir>
 *   node --experimental-transform-types --import ./scripts/corpus/register-extensionless.mjs \
 *     scripts/corpus/jumelles.ts --gap <scoresCsv>
 */
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadTake, type LoadedTake } from './loadTake.ts';
import { sliceNotes, type NoteSample } from './notes.ts';
import { percent } from './score.ts';
import { superpose, synthetizeTake, writeTake } from './synthetize.ts';

export interface JumellesSummary {
	/** The ids of the twins written, in the corpus's take order. */
	twins: readonly string[];
	/** The combinations a `noter` matrix exists for. */
	matrices: readonly string[];
}

/** The combination key the protocol pairs takes by: the readable guitar name + input kind. */
function combinationOf(take: LoadedTake): string {
	return `${take.meta.guitar}/${take.meta.input.kind}`;
}

/**
 * Writes the twin of every real take: the `noter` matrices of the same `guitar` + `input.kind`
 * (all of them — one per corde — are sliced and their notes pooled) feed the superposition. The
 * whole run synthesizes in memory first: a take whose combination has no matrix fails the
 * command listing the missing combination(s), and no partial twin is written.
 */
export function runJumelles(corpusDir: string, matrixDir: string, outDir: string): JumellesSummary {
	const realTakes = readdirSync(resolve(corpusDir))
		.filter((name) => name.endsWith('.json'))
		.sort()
		.map((name) => loadTake(corpusDir, name))
		// A take already synthesized (a twin of a previous run) is not a real take, and a
		// `noter` matrix take is the twin's own raw material — twinning it would give it a
		// meaningless twin of itself.
		.filter((take) => !take.meta.style.endsWith('-synth') && take.meta.script !== 'noter');
	if (realTakes.length === 0) throw new Error(`No real take in ${corpusDir}`);

	const matrices = new Map<string, NoteSample[]>();
	for (const name of readdirSync(resolve(matrixDir))
		.filter((name) => name.endsWith('.json'))
		.sort()) {
		const take = loadTake(matrixDir, name);
		if (take.meta.script !== 'noter') continue;
		const combination = combinationOf(take);
		const pool = matrices.get(combination) ?? [];
		pool.push(...sliceNotes(matrixDir, name).notes);
		matrices.set(combination, pool);
	}

	const missing = new Map<string, string[]>();
	const twins: { take: ReturnType<typeof synthetizeTake>; samples: Float32Array }[] = [];
	for (const take of realTakes) {
		const combination = combinationOf(take);
		const notes = matrices.get(combination);
		if (!notes || notes.length === 0) {
			const ids = missing.get(combination) ?? [];
			ids.push(take.meta.id);
			missing.set(combination, ids);
			continue;
		}
		// Both calls derive the same seed from the take id, so file and wav agree.
		twins.push({ take: synthetizeTake(take, notes), samples: superpose(take, notes) });
	}
	if (missing.size > 0) {
		const listed = [...missing.entries()]
			.sort(([a], [b]) => a.localeCompare(b))
			.map(([combination, ids]) => `${combination} (prises: ${ids.join(', ')})`)
			.join(', ');
		throw new Error(`No noter matrix for combination(s): ${listed}`);
	}
	for (const twin of twins) writeTake(outDir, twin.take, twin.samples);
	return { twins: twins.map((twin) => twin.take.id), matrices: [...matrices.keys()] };
}

// ---- le rapport d'écart -----------------------------------------------------------------------

/** The spec's reading of the twin gap, in percentage points. */
export function gapVerdict(gapPoints: number): string {
	if (gapPoints < 2) return 'instrument de mesure';
	if (gapPoints <= 5) return "barre d'erreur à rapporter";
	return 'diagnostic seulement';
}

/** One side's rate of one relation: the relation's rows over the side's rows of the group. */
interface Side {
	rate: number;
	count: number;
	total: number;
}

/** The columns `--gap` aggregates; verified against the file's own header line. */
const CSV_COLUMNS = [
	'takeId',
	'eventIndex',
	'condition',
	'windowMs',
	'threshold',
	'margin',
	'relation'
] as const;

/** The rows of one CSV line, split on commas (the corpus's fields never hold commas). */
function csvFields(line: string): string[] {
	return line.split(',').map((field) => field.trim());
}

/**
 * The condition the two sides of a pair share: the harness's condition embeds the style
 * (`kind/style/script[/guitar]`), and a twin's style is suffixed `-synth` — so the real side
 * reads `di/plaque/relier/…` where its twin reads `di/plaque-synth/relier/…`. The pair key
 * carries the condition with that suffix stripped from the style segment only, exactly the
 * segment `conditionOf` (evaluate.ts) writes.
 */
function pairedCondition(condition: string): string {
	const parts = condition.split('/');
	if (parts.length < 2) return condition;
	parts[1] = parts[1].replace(/-synth$/, '');
	return parts.join('/');
}

/**
 * The twin gap table, from the harness's `scores.csv`: per condition, window and relation, the
 * rate the judge decided that relation on the real takes vs their twins (keys paired by removing
 * the `_synth` suffix, and by the condition with the twin's `-synth` style suffix stripped), the
 * gap in percentage points, and the spec's verdict. Keys without their twin counterpart stay
 * out of the table.
 */
export function gapTable(scoresCsv: string): string {
	const lines = scoresCsv.split('\n').filter((line) => line.trim() !== '');
	if (lines.length === 0) throw new Error('Empty scores CSV');
	const header = csvFields(lines[0]);
	for (let i = 0; i < CSV_COLUMNS.length; i++) {
		if (header[i] !== CSV_COLUMNS[i]) {
			throw new Error(
				`Unexpected scores.csv header: got [${header.join(', ')}], expected the columns ${CSV_COLUMNS.join(',')}, …`
			);
		}
	}

	// Two passes: first the paired keys (a base id seen on both the real and the `_synth` side,
	// under the shared condition), whatever the row order, then the relation counts of the
	// paired keys only.
	type PairId = string; // `condition\u0000windowMs\u0000key`
	const pairs = new Set<PairId>();
	const seen = new Map<PairId, Set<'real' | 'synth'>>();
	for (const line of lines.slice(1)) {
		const fields = csvFields(line);
		const takeId = fields[0];
		const synth = takeId.endsWith('_synth');
		const side: 'real' | 'synth' = synth ? 'synth' : 'real';
		const condition = pairedCondition(fields[2]);
		const pairId: PairId = `${condition}\u0000${fields[3]}\u0000${synth ? takeId.slice(0, -'_synth'.length) : takeId}`;
		const pairSides = seen.get(pairId) ?? new Set<'real' | 'synth'>();
		pairSides.add(side);
		seen.set(pairId, pairSides);
		if (pairSides.size === 2) pairs.add(pairId);
	}

	// counts[condition][window][key][relation] — `key` is the paired base id, side `real`/`synth`.
	type Counts = Map<string, Map<string, Map<'real' | 'synth', Map<string, number>>>>;
	const counts: Counts = new Map();
	for (const line of lines.slice(1)) {
		const fields = csvFields(line);
		const takeId = fields[0];
		const synth = takeId.endsWith('_synth');
		const side: 'real' | 'synth' = synth ? 'synth' : 'real';
		const key = synth ? takeId.slice(0, -'_synth'.length) : takeId;
		const condition = pairedCondition(fields[2]);
		const windowMs = fields[3];
		if (!pairs.has(`${condition}\u0000${windowMs}\u0000${key}`)) continue;
		const byWindow = counts.get(condition) ?? new Map();
		counts.set(condition, byWindow);
		const byKey = byWindow.get(windowMs) ?? new Map();
		byWindow.set(windowMs, byKey);
		const bySide = byKey.get(key) ?? new Map();
		byKey.set(key, bySide);
		const byRelation = bySide.get(side) ?? new Map();
		bySide.set(side, byRelation);
		byRelation.set(fields[6], (byRelation.get(fields[6]) ?? 0) + 1);
	}

	const rows: string[] = [];
	for (const condition of [...counts.keys()].sort()) {
		// Windows keep the harness's own order: numerically, `final` last.
		const windowOrder = (windowMs: string): number =>
			Number.isFinite(Number(windowMs)) ? Number(windowMs) : Number.POSITIVE_INFINITY;
		const windows = [...counts.get(condition)!.entries()].sort(
			([a], [b]) => windowOrder(a) - windowOrder(b)
		);
		for (const [windowMs, byKey] of windows) {
			const relations = new Set<string>();
			const totals = new Map<'real' | 'synth', number>();
			for (const bySide of byKey.values()) {
				for (const [side, byRelation] of bySide) {
					totals.set(
						side,
						(totals.get(side) ?? 0) + [...byRelation.values()].reduce((a, b) => a + b, 0)
					);
					for (const relation of byRelation.keys()) relations.add(relation);
				}
			}
			for (const relation of [...relations].sort()) {
				const sideOf = (side: 'real' | 'synth'): Side | null => {
					const total = totals.get(side);
					if (!total) return null;
					let count = 0;
					for (const byRelation of byKey.values()) {
						count += byRelation.get(side)?.get(relation) ?? 0;
					}
					return { rate: count / total, count, total };
				};
				const real = sideOf('real');
				const synth = sideOf('synth');
				if (!real || !synth) continue;
				const gapPoints = Math.round(Math.abs(real.rate - synth.rate) * 1000) / 10;
				rows.push(
					`| ${condition} | ${windowMs} | ${relation} | ${percent(real.rate)} (${real.count}/${real.total}) | ` +
						`${percent(synth.rate)} (${synth.count}/${synth.total}) | ${gapPoints} | ${gapVerdict(gapPoints)} |`
				);
			}
		}
	}
	if (rows.length === 0) {
		throw new Error('No paired real/synth keys in the scores CSV (no `*_synth` take rows?)');
	}
	return [
		'# Écart jumeaux — réel vs synth (TAR par relation et condition)',
		'',
		'Le taux de chaque relation décidé par le juge, sur les prises réelles vs leurs jumelles',
		"(`_synth`) ; l'écart en points porte le verdict de la spec : < 2 instrument de mesure,",
		"2–5 barre d'erreur à rapporter, > 5 diagnostic seulement.",
		'',
		'| condition | fenêtre | relation | réel | synth | écart (points) | verdict |',
		'| --- | --- | --- | ---: | ---: | ---: | --- |',
		...rows
	].join('\n');
}

// ---- CLI --------------------------------------------------------------------------------------

export type JumellesCli =
	| { mode: 'jumelles'; corpusDir: string; matrixDir: string; outDir: string }
	| { mode: 'gap'; scoresCsv: string };

const USAGE =
	'Usage: node --experimental-transform-types --import ./scripts/corpus/register-extensionless.mjs scripts/corpus/jumelles.ts <corpusDir> <matrixDir> <outDir> | --gap <scoresCsv>';

/** Parses `<corpusDir> <matrixDir> <outDir>` or `--gap <scoresCsv>`; throws the usage line otherwise. */
export function parseCli(argv: readonly string[]): JumellesCli {
	if (argv[0] === '--gap') {
		if (argv.length !== 2) throw new Error(USAGE);
		return { mode: 'gap', scoresCsv: argv[1] };
	}
	if (argv.length !== 3 || argv.some((arg) => arg.startsWith('--'))) throw new Error(USAGE);
	return { mode: 'jumelles', corpusDir: argv[0], matrixDir: argv[1], outDir: argv[2] };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
	try {
		const parsed = parseCli(process.argv.slice(2));
		if (parsed.mode === 'gap') {
			console.log(gapTable(readFileSync(parsed.scoresCsv, 'utf8')));
		} else {
			const summary = runJumelles(parsed.corpusDir, parsed.matrixDir, parsed.outDir);
			console.log(
				`Wrote ${summary.twins.length} twin takes (matrices: ${summary.matrices.join(', ')}) -> ${resolve(parsed.outDir)}`
			);
		}
	} catch (error) {
		console.error(error instanceof Error ? error.message : error);
		process.exitCode = 1;
	}
}
