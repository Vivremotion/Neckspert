/**
 * Les jumelles et le rapport d'écart : pour chaque prise réelle du corpus, une jumelle
 * synthétisée — mêmes voicings, mêmes événements attendus, même combinaison, accords
 * reconstruits par superposition depuis la matrice de notes seules de la même session
 * (`synthetize.ts`). L'expérience jumelle rejoue le harnais sur corpus + jumelles, puis
 * `--gap` mesure l'écart TAR/FAR entre prise et jumelle depuis le `scores.csv` du harnais,
 * lu au point de fonctionnement de chaque condition et par passe (comme le TAR du harnais) :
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
import { operatingPoint, percent, type Outcome } from './score.ts';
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

/** The columns `--gap` aggregates; verified against the file's own header line. */
const CSV_COLUMNS = [
	'takeId',
	'eventIndex',
	'condition',
	'windowMs',
	'threshold',
	'margin',
	'relation',
	'pass'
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

/** One parsed scores.csv row, with the pair's shared condition and base take id. */
interface CsvRow {
	condition: string;
	windowMs: string;
	threshold: number;
	margin: number;
	relation: string;
	pass: string;
	side: 'real' | 'synth';
	/** The pair's base take id: the twin's `_synth` suffix stripped. */
	key: string;
}

/** Pair id: condition + window + pass + base key — a pair counts only when both sides ran the same pass. */
function pairIdOf(row: Pick<CsvRow, 'condition' | 'windowMs' | 'pass' | 'key'>): string {
	return `${row.condition}\u0000${row.windowMs}\u0000${row.pass}\u0000${row.key}`;
}

/**
 * The twin gap table, from the harness's `scores.csv`. The harness reads its own TAR/FAR at each
 * condition's operating point (the spike's rule: TAR maximal with FAR ≤ 2 % in every relation,
 * `excluded` events out of every denominator), per profile pass — so the gap is measured there
 * too, not averaged over the whole sweep grid and both passes: per condition, window, pass and
 * relation, the rate the judge decided that relation on the real takes vs their twins (keys
 * paired by removing the `_synth` suffix, and by the condition with the twin's `-synth` style
 * suffix stripped), the gap in percentage points, and the spec's verdict. Keys without their
 * twin counterpart in the same pass stay out of the table.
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

	const rows: CsvRow[] = [];
	for (const line of lines.slice(1)) {
		const fields = csvFields(line);
		const takeId = fields[0];
		const synth = takeId.endsWith('_synth');
		rows.push({
			condition: pairedCondition(fields[2]),
			windowMs: fields[3],
			threshold: Number(fields[4]),
			margin: Number(fields[5]),
			relation: fields[6],
			pass: fields[7],
			side: synth ? 'synth' : 'real',
			key: synth ? takeId.slice(0, -'_synth'.length) : takeId
		});
	}

	// First pass: the pairs (a base id seen on both the real and the `_synth` side, in the same
	// condition + window + pass), whatever the row order.
	const seen = new Map<string, Set<'real' | 'synth'>>();
	for (const row of rows) {
		const pairId = pairIdOf(row);
		const sides = seen.get(pairId) ?? new Set<'real' | 'synth'>();
		sides.add(row.side);
		seen.set(pairId, sides);
	}
	const pairs = new Set(
		[...seen.entries()].filter(([, sides]) => sides.size === 2).map(([id]) => id)
	);

	// counts[condition][window][pass][key][side] = point (`threshold|margin`) -> relation -> count.
	// Paired keys only. All real-side rows also go to `realOutcomes`, grouped by condition + window
	// + pass, to pick the operating point exactly the way the harness does (score.ts).
	type PointCounts = Map<string, Map<string, number>>; // `threshold|margin` -> relation -> count
	type SideCounts = Map<'real' | 'synth', PointCounts>;
	type KeyCounts = Map<string, SideCounts>; // pair key -> side -> point -> relation -> count
	type Counts = Map<string, Map<string, Map<string, KeyCounts>>>; // condition -> window -> pass -> key
	const counts: Counts = new Map();
	const realOutcomes = new Map<string, Outcome[]>();
	for (const row of rows) {
		if (row.side === 'real') {
			const groupKey = `${row.condition}\u0000${row.windowMs}\u0000${row.pass}`;
			const list = realOutcomes.get(groupKey) ?? [];
			list.push({
				condition: row.condition,
				relation: row.relation as Outcome['relation'],
				windowMs: Number(row.windowMs) || 0,
				takeId: row.key,
				eventIndex: 0,
				threshold: row.threshold,
				margin: row.margin,
				expectedBest: false
			});
			realOutcomes.set(groupKey, list);
		}
		if (!pairs.has(pairIdOf(row))) continue;
		const byWindow = counts.get(row.condition) ?? new Map();
		counts.set(row.condition, byWindow);
		const byPass = byWindow.get(row.windowMs) ?? new Map();
		byWindow.set(row.windowMs, byPass);
		const byKey = byPass.get(row.pass) ?? new Map();
		byPass.set(row.pass, byKey);
		const bySide = byKey.get(row.key) ?? new Map();
		byKey.set(row.key, bySide);
		const points = bySide.get(row.side) ?? new Map();
		bySide.set(row.side, points);
		const pointKey = `${row.threshold}|${row.margin}`;
		const byRelation = points.get(pointKey) ?? new Map();
		points.set(pointKey, byRelation);
		byRelation.set(row.relation, (byRelation.get(row.relation) ?? 0) + 1);
	}

	const tableRows: string[] = [];
	for (const condition of [...counts.keys()].sort()) {
		// Windows keep the harness's own order: numerically, `final` last.
		const windowOrder = (windowMs: string): number =>
			Number.isFinite(Number(windowMs)) ? Number(windowMs) : Number.POSITIVE_INFINITY;
		const windows = [...counts.get(condition)!.entries()].sort(
			([a], [b]) => windowOrder(a) - windowOrder(b)
		);
		for (const [windowMs, byPass] of windows) {
			// Passes keep the harness's order: default, measured, wide, then the rest alphabetically.
			const PASS_ORDER = ['default', 'measured', 'wide'];
			const passOrder = (pass: string): number => {
				const index = PASS_ORDER.indexOf(pass);
				return index >= 0 ? index : PASS_ORDER.length;
			};
			const passes = [...byPass.keys()].sort(
				(a, b) => passOrder(a) - passOrder(b) || a.localeCompare(b)
			);
			for (const pass of passes) {
				const byKey = byPass.get(pass)!;
				const outcomes = realOutcomes.get(`${condition}\u0000${windowMs}\u0000${pass}`);
				if (!outcomes || outcomes.length === 0) continue;
				// The harness's own reading: the condition's operating point on its real takes.
				const point = operatingPoint(outcomes);
				const pointKey = `${point.threshold}|${point.margin}`;
				// Rates at that point, paired keys only; `excluded` stays out of every denominator,
				// exactly as in the harness's TAR/FAR (score.ts `scoreOf`).
				const totals = new Map<'real' | 'synth', number>();
				const relationCounts = new Map<'real' | 'synth', Map<string, number>>();
				for (const bySide of byKey.values()) {
					for (const [side, points] of bySide) {
						const byRelation = points.get(pointKey);
						if (!byRelation) continue;
						let total = 0;
						const ofSide = relationCounts.get(side) ?? new Map<string, number>();
						relationCounts.set(side, ofSide);
						for (const [relation, count] of byRelation) {
							if (relation === 'excluded') continue;
							total += count;
							ofSide.set(relation, (ofSide.get(relation) ?? 0) + count);
						}
						totals.set(side, (totals.get(side) ?? 0) + total);
					}
				}
				const relations = new Set<string>([
					...(relationCounts.get('real')?.keys() ?? []),
					...(relationCounts.get('synth')?.keys() ?? [])
				]);
				for (const relation of [...relations].sort()) {
					const sideOf = (side: 'real' | 'synth') => {
						const total = totals.get(side);
						if (!total) return null;
						const count = relationCounts.get(side)?.get(relation) ?? 0;
						return { rate: count / total, count, total };
					};
					const real = sideOf('real');
					const synth = sideOf('synth');
					if (!real || !synth) continue;
					const gapPoints = Math.round(Math.abs(real.rate - synth.rate) * 1000) / 10;
					tableRows.push(
						`| ${condition} | ${windowMs} | ${pass} | ${relation} | ${percent(real.rate)} (${real.count}/${real.total}) | ` +
							`${percent(synth.rate)} (${synth.count}/${synth.total}) | ${gapPoints} | ${gapVerdict(gapPoints)} |`
					);
				}
			}
		}
	}
	if (tableRows.length === 0) {
		throw new Error('No paired real/synth keys in the scores CSV (no `*_synth` take rows?)');
	}
	return [
		'# Écart jumeaux — réel vs synth (TAR par relation et condition, au point de fonctionnement)',
		'',
		'Le taux de chaque relation décidé par le juge, sur les prises réelles vs leurs jumelles',
		'(`_synth`), lu au point de fonctionnement de chaque condition (règle du spike : TAR maximal,',
		'FAR ≤ 2 % par relation) et par passe, les événements `excluded` hors dénominateur comme dans',
		"le TAR du harnais ; l'écart en points porte le verdict de la spec : < 2 instrument de mesure,",
		"2–5 barre d'erreur à rapporter, > 5 diagnostic seulement.",
		'',
		'| condition | fenêtre | passe | relation | réel | synth | écart (points) | verdict |',
		'| --- | --- | --- | --- | ---: | ---: | ---: | --- |',
		...tableRows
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
