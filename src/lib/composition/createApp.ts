import { dev } from '$app/environment';
import { SessionMemory } from '$lib/application/session/sessionMemory';
import { createAppServices } from '$lib/application/services/createAppServices';
import { SET_PRESENTERS, VIEW_PRESENTERS } from '$lib/application/sets';
import { attackSensor, chordSensor, noteSensor, tapSensor } from '$lib/application/session/sensors';
import type { AppServices } from '$lib/application/app';
import { createDefinitionsService } from '$lib/application/definitions/service';
import { WebAudioClock } from '$lib/infrastructure/audio/clock';
import { CalibrationService, REFERENCE_ATTACK_CONFIG } from '$lib/infrastructure/audio/calibration';
import { PresenceNoteDetector, WebAudioNoteDetector } from '$lib/infrastructure/audio/detection';
import { WebAudioAttackDetector } from '$lib/infrastructure/audio/attacks';
import { TakeBuffer, WebAudioInput } from '$lib/infrastructure/audio/input';
import { WebAudioSoundScheduler } from '$lib/infrastructure/audio/sounds';
import { NnlsChordVerifier, PresenceChordVerifier } from '$lib/infrastructure/audio/chords';
import {
	buildDiagnosticArchive,
	buildOracleArchive,
	oracleReport
} from '$lib/infrastructure/diagnostics';
import {
	createDatabase,
	DexieAttemptRepository,
	DexieBackup,
	DexieCardStateRepository,
	DexieLevelStateRepository,
	DexieSessionRepository,
	DexieSettingsRepository
} from '$lib/infrastructure/storage';
import { DexieDefinitionFileRepository } from '$lib/infrastructure/storage/DexieDefinitionFileRepository';
import { LocalStorageLoadMark } from '$lib/infrastructure/storage/LocalStorageLoadMark';
import { createDiagnosticJournal, journalNotes } from './diagnostics';
import { CATALOG_FILES } from './catalogFiles';
import { loadDefinitions, loadedDefinitions } from './definitions';

export interface CreateAppOptions {
	/** Injected in tests. Production uses the browser AudioContext via WebAudioClock. */
	createContext?: () => AudioContext;
	/** Injected in tests. Production uses the default Dexie name `neckspert-play`. */
	databaseName?: string;
	/** Injected in tests. Production uses `neckspert-play-diagnostics`. */
	diagnosticsDatabaseName?: string;
	/**
	 * Which chord verifier answers the 'chord' sensor: 'presence' (the standalone detect lib:
	 * noteTracker + chordMatcher, default) or 'nnls' (the harmonic-comb judge).
	 */
	chordVerifier?: 'presence' | 'nnls';
	/**
	 * Which note detector answers the 'note' sensor: 'tracker' (the standalone detect lib's
	 * AttackPitchReader, default) or 'legacy' (two-window confirmation).
	 */
	noteDetector?: 'tracker' | 'legacy';
}

/**
 * Composition root. One WebAudioClock owns the single AudioContext (lazy on resume).
 * The sounds and the detector share () => clock.context(). One audio input feeds both the note
 * detector and the chord verifier; the detector opens and closes it. One Dexie database feeds
 * every repository and DexieBackup. Calibration measures the input it is given and may open a
 * second input, the computer's mic, to compare the playing input with. The diagnostic
 * journal has its own database: the input opens a take each time it opens, and the input and the
 * chord verifier write to it; the core never sees it. Before anything reads them, the registries
 * are filled from the definition files of `catalog/`; `definitions.ready()` loads them again with
 * the imported files stored, and replacing the data from a backup reloads them.
 */
export function createApp(options: CreateAppOptions = {}): AppServices {
	// The catalog's definition files, read as text at build time, unless something is loaded
	// already (tests register their own objects before calling). A refusal is reported, never fatal.
	if (loadedDefinitions() === null) loadDefinitions({ catalog: CATALOG_FILES });
	const clock = new WebAudioClock(options.createContext);
	const context = () => clock.context();
	// The one path of the sounds of the exercises played cycle after cycle (the click, demonstrations).
	const sounds = new WebAudioSoundScheduler(context);

	const db = createDatabase(options.databaseName);
	const attempts = new DexieAttemptRepository(db);
	const cards = new DexieCardStateRepository(db);
	const sessions = new DexieSessionRepository(db);
	const levels = new DexieLevelStateRepository(db);
	const settings = new DexieSettingsRepository(db);
	const backup = new DexieBackup(db);
	// The imported definition files, loaded after the catalog once `ready()` has read them.
	const definitions = createDefinitionsService({
		files: new DexieDefinitionFileRepository(db),
		load: (imported) => loadDefinitions({ catalog: CATALOG_FILES, imported }),
		now: () => Date.now(),
		// Kept across page loads: a load of the imported files that never finished is not tried
		// again at the next start.
		mark: new LocalStorageLoadMark()
	});

	const journal = createDiagnosticJournal(settings, { name: options.diagnosticsDatabaseName });
	const input = new WebAudioInput(context, { resume: () => clock.resume(), diagnostics: journal });
	const attacks = new WebAudioAttackDetector(input, { diagnostics: journal });
	const detector =
		options.noteDetector === 'legacy'
			? new WebAudioNoteDetector(context, { input, attacks })
			: new PresenceNoteDetector(input, attacks);
	const chords =
		options.chordVerifier === 'nnls'
			? new NnlsChordVerifier(input, attacks, { diagnostics: journal })
			: new PresenceChordVerifier(input, attacks, { diagnostics: journal });
	// The input of the last run of a rhythm exercise, kept in memory to be heard again.
	const takes = new TakeBuffer(input, context);
	journalNotes(journal, detector);

	const calibration = new CalibrationService({
		clock,
		sounds,
		detector,
		attacks,
		// The computer's mic, opened beside the playing input in the same context (one clock),
		// raw (Firefox's echo cancellation would remove the clicks it must hear), unjournaled, and
		// closed when the calibration ends.
		openSecondInput: async (deviceId) => {
			const mic = new WebAudioInput(context, { resume: () => clock.resume(), raw: true });
			try {
				await mic.start(deviceId);
			} catch (error) {
				mic.stop();
				throw error;
			}
			// A tracker more sensitive than the playing input's: the clicks from monitors a metre
			// away can stay under the default threshold. Noise is left out by the listen cluster.
			const micAttacks = new WebAudioAttackDetector(mic, { config: REFERENCE_ATTACK_CONFIG });
			return { attacks: micAttacks, close: () => mic.stop() };
		},
		// In dev builds, each phase's raw data goes to the console: a hardware run explains itself.
		log: import.meta.env.DEV
			? (phase, data) => console.info(`[calibration] ${phase}`, data)
			: undefined
	});

	return createAppServices({
		clock,
		detector,
		attempts,
		cards,
		sessions,
		levels,
		sounds,
		takes,
		memory: new SessionMemory(),
		settings,
		backup,
		definitions,
		calibration,
		diagnostics: {
			usage: () => journal.usage(),
			exportArchive: async () => buildDiagnosticArchive(journal, await backup.exportAll()),
			oracleArchive: async () => buildOracleArchive(journal, await attempts.all(), Math.random),
			oracleReport,
			clear: () => journal.clear()
		},
		now: () => Date.now(),
		random: () => Math.random(),
		development: dev,
		newId: () => crypto.randomUUID(),
		presenters: SET_PRESENTERS,
		views: VIEW_PRESENTERS,
		sensors: {
			note: noteSensor(detector),
			tap: tapSensor(),
			chord: chordSensor(chords),
			attack: attackSensor(attacks)
		}
	});
}
