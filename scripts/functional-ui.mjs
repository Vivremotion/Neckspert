/**
 * Functional checks for the screens served under /dev, and for the real pages (the home, the
 * Library, the settings' imported files, sessions played past their first prompts), in a real
 * browser. Not a unit test: it loads the dev servers and drives the pages.
 *
 * Start the dev servers from the checkout under test, on the ports it expects
 * (5201 serves /dev/rhythm, override with RHYTHM_URL; the real pages are played on APP_URL,
 * http://127.0.0.1:5191 by default, whose site data is cleared first):
 *   for port in 5191 5180 5193 5201; do
 *     npx vite dev --port $port --strictPort --host 127.0.0.1 &
 *   done
 *
 *   node scripts/functional-ui.mjs
 *
 * Behavior failures, uncaught page exceptions on the real pages and text under 16px all exit 1.
 * Chrome is launched headless on its own debugging port, with a fake microphone (a sine wave,
 * `FAKE_MICROPHONE`: it plays nothing a session takes as right); nothing is added to package.json.
 */
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';

const APP_URL = process.env.APP_URL ?? 'http://127.0.0.1:5191';

/** The catalog's definition files, read from the checkout under test. */
const CATALOG = ['notes', 'chords', 'changes', 'rhythm', 'routines'].map((name) =>
	JSON.parse(readFileSync(new URL(`../catalog/${name}.json`, import.meta.url), 'utf8'))
);
const catalogSkills = CATALOG.flatMap((file) => file.skills ?? []);
const catalogExercises = CATALOG.flatMap((file) => file.exercises ?? []);
const catalogRoutines = CATALOG.flatMap((file) => file.routines ?? []);
/** An exercise's name in French as the Library tells it: its title, else its skill's name. */
const titleOf = (exercise) =>
	exercise.title?.fr ?? catalogSkills.find((skill) => skill.id === exercise.practices)?.name.fr;

/**
 * Imported through the settings, written here only, nothing private: a skill and a figure
 * exercise on a public figure (a C major scale, every quarter note heard as an attack), a skill
 * and a passages exercise reading the catalog's blues on G-B-E with no opening (a passages
 * exercise a fresh profile can play), and a routine over a catalog exercise.
 */
const IMPORTED_FILE = {
	format: 0,
	skills: [
		{
			id: 'functional-line',
			name: { fr: 'Tenir une gamme', en: 'Hold a scale' },
			items: 'figure',
			memory: false
		},
		{
			id: 'functional-changes',
			name: { fr: 'Lire le blues', en: 'Read the blues' },
			items: 'change',
			memory: false
		}
	],
	exercises: [
		{
			id: 'functional-scale',
			title: { fr: 'Gamme importée', en: 'Imported scale' },
			practices: 'functional-line',
			params: {
				accompaniment: { clicks: { beats: [1, 2, 3, 4], accent: [1] }, bars: ['on'] },
				cycleBars: 2,
				window: { ms: 80 },
				feedback: 'every-cycle',
				listen: 'free',
				cursor: true,
				pacing: { listenInBars: 1, roundsPerBreath: 1, breathMinMs: 4000 },
				thresholds: { regularity: 40, holdOffset: 60, holdDrift: 25, precision: 60 }
			},
			tempo: 90,
			view: 'figure',
			round: {
				expectations: [
					{
						figure: { item: 'figure' },
						at: { bars: 0 },
						sensor: 'attack',
						content: null,
						window: { param: 'window' }
					}
				],
				accompaniment: { param: 'accompaniment' },
				length: { bars: { param: 'cycleBars' } },
				handover: 'end',
				policy: {
					unit: 'cycle',
					verdict: 'cycle',
					correction: false,
					pairing: { mode: 'alignment' }
				}
			},
			figures: [{ id: 'scale', lilypond: "c'4 d'4 e'4 f'4 | g'4 a'4 b'4 c''4" }],
			pick: 'loop',
			levels: [{ params: {} }]
		},
		{
			id: 'functional-blues',
			title: { fr: 'Blues importé', en: 'Imported blues' },
			practices: 'functional-changes',
			view: 'grid-scroll',
			presentation: { primary: '{symbol}', secondary: '{title}' },
			tempo: 80,
			params: { strings: [3, 2, 1] },
			round: {
				prompt: { lead: 1 },
				expectations: [
					{
						at: { beats: 0 },
						sensor: 'chord',
						content: { family: 'chord-shapes' },
						window: { ms: { param: 'windows.perfectMs' } }
					}
				],
				length: { beats: { item: 'change-beats' } },
				handover: 'end',
				countEndsOn: 'target',
				policy: {
					unit: 'response',
					verdict: 'response',
					correction: false,
					pairing: {
						mode: 'first-answer',
						opens: {
							beforeMs: { param: 'windows.gridEarlyMs' },
							maxBeats: { param: 'windows.gridEarlyMaxBeats' }
						},
						lateMs: { param: 'windows.lateMs' },
						lateCapture: 'to-end'
					}
				}
			},
			passages: { of: { grid: ['blues-f'] }, members: { family: 'grid-changes' } }
		}
	],
	routines: [
		{
			id: 'functional-anchor',
			title: { fr: 'Ancrage importé', en: 'Imported anchor' },
			exercises: ['chord-anchor']
		}
	]
};
const IMPORTED_NAME = 'functional.json';

/**
 * Plays the session on the page from its start screen until `done` holds or `timeoutMs` passes:
 * « Commencer », then a how-to's pause resumed and a free-time prompt answered with its first key.
 * Returns what was seen: the prompts met (entries into « awaiting »), the breath (the run played
 * shown), the statuses, the text at the end.
 */
const PLAY = `async (doneSource, timeoutMs) => {
	const done = eval(doneSource);
	const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
	const status = () => document.querySelector('[data-status]')?.getAttribute('data-status') ?? 'absent';
	const button = (label) =>
		[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === label && !b.disabled);
	// The play frame first (a home block's « Commencer » is not the session's), then its start.
	for (let i = 0; i < 100 && !document.querySelector('[data-status]'); i++) await wait(50);
	for (let i = 0; i < 100 && !button('Commencer'); i++) await wait(50);
	const startable = Boolean(button('Commencer'));
	button('Commencer')?.click();
	const seen = { startable, prompts: 0, breath: false, afterBreath: 0, statuses: [] };
	let last = null;
	const started = Date.now();
	const until = started + timeoutMs;
	while (Date.now() < until) {
		const now = status();
		if (now !== last) {
			seen.statuses.push(now);
			if (now === 'awaiting') seen.prompts++;
			last = now;
		}
		// The status stays « awaiting » through a breath: past it is the run played shown, then
		// no longer shown (the next run under way).
		const played = Boolean(document.querySelector('[data-testid="figure-played"]'));
		if (played) {
			if (!seen.breath) seen.breathAt = (Date.now() - started) / 1000;
			seen.breath = true;
		} else if (seen.breath) seen.afterBreath++;
		if (now === 'paused') button('Reprendre')?.click();
		if (now === 'awaiting') {
			const key = document.querySelector('[role="group"] button:not([disabled])');
			key?.click();
		}
		// A closed session may leave for its summary between two polls.
		if (now === 'finished' || location.pathname.startsWith('/summary') || done(seen)) break;
		await wait(50);
	}
	seen.text = document.body.innerText;
	seen.url = location.pathname + location.search;
	// A text of an engraving is drawn at its own size times the drawing's zoom.
	seen.texts = [...document.querySelectorAll('body *')]
		.filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()))
		.map((el) => {
			const size = parseFloat(getComputedStyle(el).fontSize);
			const zoom = el instanceof SVGElement ? (el.getScreenCTM?.()?.a ?? 1) : 1;
			return { text: el.textContent.trim().slice(0, 60), fontSize: (size * zoom) + 'px' };
		});
	return seen;
}`;

/** Runs `PLAY` on a page, done when `done` (a function's source, of what was seen) holds. */
const play = (page, done, timeoutMs) =>
	evaluate(page.call, `() => (${PLAY})(${JSON.stringify(done)}, ${timeoutMs})`);
/** Past its first prompts: two entered. */
const PAST_PROMPTS = '(seen) => seen.prompts >= 2';
/** Past its breath: the run played shown, then gone (the next run under way). */
const PAST_BREATH = '(seen) => seen.breath && seen.afterBreath >= 1';

/** Clicks the block of the page whose title is `title` (a link or a button); false when none. */
const clickBlock = (page, title) =>
	evaluate(
		page.call,
		`async () => {
			const find = () => [...document.querySelectorAll('.title a, .title button')].find(
				(el) => el.querySelector('b')?.textContent.trim() === ${JSON.stringify(title)}
			);
			for (let i = 0; i < 100 && !find(); i++) await new Promise((resolve) => setTimeout(resolve, 50));
			const block = find();
			block?.click();
			return Boolean(block);
		}`
	);

/** The blocks on the page: each title, whether it leads somewhere, and its small line. */
const blocksOf = (page) =>
	evaluate(
		page.call,
		`async () => {
			for (let i = 0; i < 100 && !document.querySelector('.title b'); i++) {
				await new Promise((resolve) => setTimeout(resolve, 50));
			}
			return [...document.querySelectorAll('.title b')].map((b) => {
			const row = b.closest('li') ?? b.parentElement.parentElement.parentElement;
			return {
				title: b.textContent.trim(),
				link: b.closest('a')?.getAttribute('href') ?? null,
				button: Boolean(b.closest('button')),
				text: row?.innerText ?? ''
			};
			});
		}`
	);

const textsOf = (page) =>
	evaluate(
		page.call,
		`() => ({
			text: document.body.innerText,
			links: [...document.querySelectorAll('a')].map((a) => a.textContent.trim()),
			nav: [...document.querySelectorAll('nav a')].map((a) => a.textContent.trim()),
			texts: [...document.querySelectorAll('body *')]
				.filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()))
				.map((el) => ({ text: el.textContent.trim().slice(0, 60), fontSize: getComputedStyle(el).fontSize }))
		})`
	);

const CHROME =
	process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = Number(process.env.CDP_PORT ?? 9333);
const MIN_PX = 16;

const chrome = spawn(
	CHROME,
	[
		'--headless=new',
		`--remote-debugging-port=${PORT}`,
		`--user-data-dir=/tmp/neckspert-functional-chrome-${PORT}`,
		'--no-first-run',
		'--disable-gpu',
		// A session opens the microphone: a fake one, granted without a prompt, and sound
		// played without a gesture.
		'--use-fake-ui-for-media-stream',
		'--use-fake-device-for-media-stream',
		'--autoplay-policy=no-user-gesture-required',
		'about:blank'
	],
	{ stdio: 'ignore' }
);

let ws;
const pending = new Map();
let seq = 0;
/** Uncaught exceptions of the pages, with the session of their target. */
const exceptions = [];

function send(method, params = {}, sessionId) {
	const id = ++seq;
	const message = { id, method, params };
	if (sessionId) message.sessionId = sessionId;
	return new Promise((resolve, reject) => {
		pending.set(id, { resolve, reject });
		ws.send(JSON.stringify(message));
	});
}

async function connect() {
	for (let i = 0; i < 40; i++) {
		try {
			const version = await fetch(`http://127.0.0.1:${PORT}/json/version`).then((r) => r.json());
			ws = new WebSocket(version.webSocketDebuggerUrl);
			await new Promise((resolve, reject) => {
				ws.addEventListener('open', resolve, { once: true });
				ws.addEventListener('error', reject, { once: true });
			});
			ws.addEventListener('message', (event) => {
				const message = JSON.parse(event.data);
				if (message.method === 'Runtime.exceptionThrown') {
					const details = message.params.exceptionDetails;
					exceptions.push({
						sessionId: message.sessionId,
						text: details.exception?.description ?? details.text
					});
				}
				if (message.id && pending.has(message.id)) {
					const { resolve, reject } = pending.get(message.id);
					pending.delete(message.id);
					if (message.error) reject(new Error(message.error.message));
					else resolve(message.result);
				}
			});
			return;
		} catch {
			await delay(150);
		}
	}
	throw new Error('Chrome debugging port did not open');
}

async function open(url) {
	const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
	const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
	const call = (method, params = {}) => send(method, params, sessionId);
	await call('Page.enable');
	await call('Runtime.enable');
	await call('Page.navigate', { url });
	await delay(700);
	return call;
}

/**
 * The fake microphone of the real pages: a quiet 440 Hz sine wave. Chrome's own fake capture
 * device (`--use-fake-device-for-media-stream`) never answers `getUserMedia` in headless Chrome
 * on macOS (seen on 2026-11-20), so a session would never leave its start screen; this stream
 * takes its place before any script of the page runs.
 */
const FAKE_MICROPHONE = `(() => {
	const devices = navigator.mediaDevices;
	if (!devices) return;
	const real = devices.getUserMedia.bind(devices);
	devices.getUserMedia = async (constraints) => {
		if (!constraints || !constraints.audio) return real(constraints);
		const context = new AudioContext();
		const oscillator = context.createOscillator();
		oscillator.frequency.value = 440;
		const gain = context.createGain();
		gain.gain.value = 0.05;
		const destination = context.createMediaStreamDestination();
		oscillator.connect(gain).connect(destination);
		oscillator.start();
		return destination.stream;
	};
})();`;

/**
 * A real page of the app: its calls, the exceptions it threw so far, and `close`. Its
 * exceptions are read by `noExceptions`.
 */
async function openApp(path) {
	const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
	const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
	const call = (method, params = {}) => send(method, params, sessionId);
	await call('Page.enable');
	await call('Runtime.enable');
	await call('Page.addScriptToEvaluateOnNewDocument', { source: FAKE_MICROPHONE });
	await call('Page.navigate', { url: `${APP_URL}${path}` });
	await delay(1200);
	return {
		call,
		thrown: () => exceptions.filter((e) => e.sessionId === sessionId).map((e) => e.text),
		close: () => send('Target.closeTarget', { targetId })
	};
}

function noExceptions(page, where) {
	const thrown = page.thrown();
	check(
		assert(
			thrown.length === 0,
			thrown.length === 0
				? `${where} : aucune exception`
				: `${where} : ${thrown.length} exception(s) — ${thrown[0].split('\n')[0]}`
		)
	);
}

async function evaluate(call, expression) {
	const result = await call('Runtime.evaluate', {
		expression: `(${expression})()`,
		awaitPromise: true,
		returnByValue: true
	});
	if (result.exceptionDetails) {
		throw new Error(result.exceptionDetails.text || 'page exception');
	}
	return result.result.value;
}

function assert(condition, message) {
	return condition ? { ok: true, message } : { ok: false, message };
}

const behavior = [];
const tiny = [];

function check(result) {
	behavior.push(result);
	const mark = result.ok ? 'ok' : 'FAIL';
	console.log(`  ${mark}  ${result.message}`);
}

function noteTiny(page, rows) {
	for (const row of rows) {
		const px = Number.parseFloat(row.fontSize);
		if (px < MIN_PX) tiny.push({ page, ...row, px });
	}
}

try {
	await connect();

	console.log('\nAccueil /dev/home');
	{
		const call = await open('http://127.0.0.1:5191/dev/home');
		const page = await evaluate(
			call,
			`() => {
				const buttons = [...document.querySelectorAll('button')].map((b) => b.textContent.trim());
				const links = [...document.querySelectorAll('a')].map((a) => a.textContent.trim());
				const nav = [...document.querySelectorAll('nav a')].map((a) => a.textContent.trim());
				const texts = [...document.querySelectorAll('body *')]
					.filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()))
					.map((el) => ({ text: el.textContent.trim().slice(0, 60), fontSize: getComputedStyle(el).fontSize }));
				return { buttons, links, nav, texts, text: document.body.innerText };
			}`
		);
		const count = (label) => page.buttons.filter((b) => b === label).length;
		const body = page.text.toLocaleLowerCase('fr');
		check(assert(count('Apprentissage') > 0, 'le bouton Apprentissage est présent'));
		check(assert(count('Triades') > 0, 'le bouton Triades est présent'));
		check(
			assert(
				!page.links.some((link) => link.startsWith('Exercices')),
				'l’accueil n’a plus de bloc Exercices'
			)
		);
		check(
			assert(
				page.nav.join('|') === 'Pratiquer|Bibliothèque|Progrès|Réglages',
				`la navigation a ses quatre liens (${page.nav.join('|')})`
			)
		);
		check(assert(body.includes('6 révisions dues'), 'les révisions dues sont comptées'));
		check(assert(body.includes('dans 2 h'), 'la prochaine révision est « Dans 2 h »'));
		check(assert(!body.includes('écart au temps'), 'l’écart au temps n’est plus affiché'));
		check(assert(!body.includes('plus près'), 'la tendance n’est plus affichée'));
		check(
			assert(body.includes('rien à jouer pour l’instant'), 'sans routine ouverte, rien à jouer')
		);
		check(
			assert(
				body.includes('une partie du catalogue n’a pas pu être chargée'),
				'le catalogue amputé est dit'
			)
		);
		noteTiny('home', page.texts);
	}

	console.log('\nBilan /dev/summary');
	{
		const call = await open('http://127.0.0.1:5191/dev/summary');
		const page = await evaluate(
			call,
			`() => ({
				text: document.body.innerText,
				texts: [...document.querySelectorAll('body *')]
					.filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()))
					.map((el) => ({ text: el.textContent.trim().slice(0, 60), fontSize: getComputedStyle(el).fontSize }))
			})`
		);
		const summary = page.text.toLocaleLowerCase('fr');
		check(assert(summary.includes('notes apprises'), 'les notes apprises sont affichées'));
		check(assert(summary.includes('triades apprises'), 'les triades apprises sont affichées'));
		check(
			assert(!summary.includes('pas de fatigue'), 'le bilan ne dit rien de la fatigue absente')
		);
		check(
			assert(summary.includes('prochaines révisions'), 'les prochaines révisions sont affichées')
		);
		check(assert(summary.includes('dans 2 h'), 'l’heure conseillée est « Dans 2 h »'));
		check(assert(summary.includes('niveau atteint'), 'le niveau atteint du rythme est affiché'));
		noteTiny('summary', page.texts);
	}

	console.log('\nCarte /dev/map');
	{
		const call = await open('http://127.0.0.1:5191/dev/map');
		const page = await evaluate(
			call,
			`() => {
				const cells = [...document.querySelectorAll('[role="gridcell"]')];
				const rows = [...document.querySelectorAll('[role="row"]')];
				return {
					count: cells.length,
					rowCount: rows.length,
					first: cells[0]?.getAttribute('aria-label') ?? '',
					lastRowFirst: rows.at(-1)?.querySelector('[role="gridcell"]')?.getAttribute('aria-label') ?? '',
					texts: [...document.querySelectorAll('.pitch, .dirs span')].map((el) => ({
						text: el.textContent.trim().slice(0, 40),
						fontSize: getComputedStyle(el).fontSize
					}))
				};
			}`
		);
		check(assert(page.count === 66, `la carte a 66 cases (${page.count})`));
		check(assert(page.rowCount === 6, `la carte a 6 cordes (${page.rowCount})`));
		check(
			assert(
				page.first.includes('6') && page.first.includes('0'),
				`corde 6, case 0 en haut (${page.first})`
			)
		);
		check(
			assert(
				page.lastRowFirst.includes('1'),
				`la dernière corde est la corde 1 (${page.lastRowFirst})`
			)
		);
		noteTiny('map', page.texts);
	}

	console.log('\nMode 2 /dev/identify');
	{
		const call = await open('http://127.0.0.1:5180/dev/identify');
		// The cold dev server can still be compiling while the page is already open.
		await evaluate(
			call,
			`async () => {
			for (let i=0; i<100 && !document.querySelector('.answer-keys button'); i++)
				await new Promise(resolve => setTimeout(resolve, 50));
			return Boolean(document.querySelector('.answer-keys button'));
		}`
		);
		const before = await evaluate(
			call,
			`() => {
				const buttons = [...document.querySelectorAll('[role="group"] button')];
				return {
					labels: buttons.map((b) => b.getAttribute('aria-label')),
					group: document.querySelector('[role="group"]')?.getAttribute('aria-label'),
					status: document.querySelector('[data-status]')?.getAttribute('data-status'),
					world: document.querySelector('.play') ? 'quiet' : undefined,
					keys: Boolean(document.querySelector('.answer-keys')),
					lane: Boolean(document.querySelector('.lane')),
					prompt: document.body.innerText.includes('case 8'),
					texts: [...document.querySelectorAll('body *')]
						.filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()))
						.map((el) => ({ text: el.textContent.trim().slice(0, 60), fontSize: getComputedStyle(el).fontSize }))
				};
			}`
		);
		check(assert(before.labels.length === 12, `le clavier a 12 touches (${before.labels.length})`));
		check(assert(before.group === 'Nom de la note', `le clavier est nommé (${before.group})`));
		check(assert(before.labels[0] === 'C', `l’ordre commence par C (${before.labels[0]})`));
		check(
			assert(
				before.labels.some((l) => l === 'F# / Gb'),
				'les altérations affichent dièse et bémol'
			)
		);
		check(
			assert(
				before.world === 'quiet' && before.keys,
				`le cadre de jeu montre le clavier de réponse, au calme (${before.world})`
			)
		);
		check(assert(before.lane === false, 'la piste est absente en mode 2'));
		check(assert(before.prompt, 'la consigne « case 8 » est visible'));
		const after = await evaluate(
			call,
			`async () => {
				const buttons = () => [...document.querySelectorAll('[role="group"] button')];
				buttons()[0].click();
				buttons()[1].click();
				await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
				const pad = buttons();
				return {
					disabled: pad.filter((b) => b.disabled).length,
					text: document.body.innerText
				};
			}`
		);
		check(
			assert(
				after.disabled === 12,
				`le premier toucher verrouille les 12 touches (${after.disabled})`
			)
		);
		check(assert(after.text.includes('C joué'), 'la note jouée s’affiche après le toucher'));
		noteTiny('identify', before.texts);
	}

	console.log('\nMode 1 /session/demo');
	{
		const call = await open('http://127.0.0.1:5180/session/demo');
		const page = await evaluate(
			call,
			`async () => {
				// The count-in, then the first note on its lane.
				for (let i = 0; i < 80 && !document.querySelector('[data-status="awaiting"]'); i++) {
					await new Promise((resolve) => setTimeout(resolve, 50));
				}
				return {
					status: document.querySelector('[data-status]')?.getAttribute('data-status') ?? 'absent',
					world: document.querySelector('.play') ? 'quiet' : undefined,
					lane: Boolean(document.querySelector('.lane-view .lane')),
					prompt: document.body.innerText.includes('corde de B'),
					pad: [...document.querySelectorAll('button')].filter((b) => b.textContent.trim() === 'C').length,
					texts: [...document.querySelectorAll('body *')]
						.filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()))
						.map((el) => ({ text: el.textContent.trim().slice(0, 60), fontSize: getComputedStyle(el).fontSize }))
				};
			}`
		);
		check(
			assert(
				['count-in', 'awaiting', 'verdict'].includes(page.status),
				`la démo du mode 1 tourne (${page.status}), sans bouton Commencer : elle démarre seule`
			)
		);
		check(
			assert(
				page.world === 'quiet' && page.lane,
				`la piste des notes est dans le cadre de jeu, au calme (${page.world})`
			)
		);
		check(assert(page.prompt, 'la première note est donnée sur sa corde (corde de B)'));
		check(assert(page.pad === 0, 'le pavé du mode 2 n’est pas affiché'));
		noteTiny('session-demo', page.texts);
	}

	console.log('\nTriade /session/demo?shot=triad');
	for (const [name, query, miss] of [
		['consigne', 'shot=triad', false],
		['raté dessiné', 'shot=triad&miss=1', true]
	]) {
		const call = await open(`http://127.0.0.1:5180/session/demo?${query}`);
		const page = await evaluate(
			call,
			`async () => {
				for (let i = 0; i < 80 && !document.querySelector('[data-status="awaiting"], [data-status="verdict"]'); i++) {
					await new Promise((resolve) => setTimeout(resolve, 50));
				}
				return {
					world: document.querySelector('.play') ? 'quiet' : undefined,
					lane: Boolean(document.querySelector('.lane-view .lane')),
					shapes: document.querySelectorAll('.lane-view .centre .chord-shape').length,
					misses: document.querySelectorAll('[data-testid="miss"]').length,
					band: document.querySelector('.lane .band-name')?.textContent ?? null,
					text: document.body.innerText,
					texts: [...document.querySelectorAll('body *')]
						.filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()))
						.map((el) => ({ text: el.textContent.trim().slice(0, 60), fontSize: getComputedStyle(el).fontSize }))
				};
			}`
		);
		check(
			assert(
				page.world === 'quiet' && page.lane,
				`la piste de la triade est dans le cadre de jeu, au calme (${name}, ${page.world})`
			)
		);
		check(assert(page.band === 'F#dim', `l’accord est sur la bande (${name}: ${page.band})`));
		check(
			assert(
				miss
					? page.misses === 1 && page.shapes === 2
					: page.shapes === 1 && page.text.includes('sol‑si‑mi'),
				miss
					? `le raté dessine ce qui a été joué et ce qui était attendu (${page.shapes} formes)`
					: `la consigne montre la forme et les cordes (${page.shapes} forme)`
			)
		);
		noteTiny(`triad-${name}`, page.texts);
	}

	console.log('\nCalibration /dev/calibration');
	{
		const call = await open('http://127.0.0.1:5193/dev/calibration');
		const run = await evaluate(
			call,
			`async () => {
				const click = (label) => {
					const button = [...document.querySelectorAll('button')].find((b) => b.textContent.includes(label));
					button?.click();
				};
				const frame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
				const has = (s) => document.body.innerText.toLocaleLowerCase('fr').includes(s);
				const headphone = has('porte un casque');
				click('Calibrer');
				await frame();
				const progress = /4\\s*\\/\\s*16/.test(document.body.innerText);
				click('Annuler');
				await frame();
				const cancelled = has('annulée');
				click('Réessayer');
				await frame();
				const idle = has('calibrer') && !has('annulée');
				const texts = [...document.querySelectorAll('body *')]
					.filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()))
					.map((el) => ({ text: el.textContent.trim().slice(0, 60), fontSize: getComputedStyle(el).fontSize }));
				return { headphone, progress, cancelled, idle, texts, sample: document.body.innerText.slice(0, 300) };
			}`
		);
		if (!run.headphone || !run.progress || !run.cancelled || !run.idle) {
			console.log('  …', run.sample.replace(/\\s+/g, ' '));
		}
		check(assert(run.headphone, 'le micro intégré recommande un casque'));
		check(assert(run.progress, 'Calibrer affiche la progression 4 / 16'));
		check(assert(run.cancelled, 'Annuler affiche l’annulation'));
		check(assert(run.idle, 'Réessayer revient à l’état initial'));
		noteTiny('calibration', run.texts);
	}

	console.log('\nRéglages /dev/settings');
	{
		const call = await open('http://127.0.0.1:5193/dev/settings');
		const run = await evaluate(
			call,
			`async () => {
				const click = (label) =>
					[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === label)?.click();
				const frame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
				click('EN');
				await frame();
				const english = document.body.innerText.toLocaleLowerCase('fr').includes('settings') && document.body.innerText.toLocaleLowerCase('fr').includes('language');
				click('FR');
				await frame();
				const french = document.body.innerText.toLocaleLowerCase('fr').includes('réglages');
				const link = document.querySelector('a.calibration-link')?.getAttribute('href');
				const input = document.querySelector('input[type="file"]');
				const file = new File(['{}'], 'backup.json', { type: 'application/json' });
				const transfer = new DataTransfer();
				transfer.items.add(file);
				input.files = transfer.files;
				input.dispatchEvent(new Event('change', { bubbles: true }));
				await frame();
				const confirm = document.body.innerText.toLocaleLowerCase('fr').includes('remplacer les données actuelles');
				const texts = [...document.querySelectorAll('body *')]
					.filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()))
					.map((el) => ({ text: el.textContent.trim().slice(0, 60), fontSize: getComputedStyle(el).fontSize }));
				return { english, french, link, confirm, texts, sample: document.body.innerText.slice(0, 400) };
			}`
		);
		if (!run.english || !run.french || !run.confirm) {
			console.log('  …', run.sample.replace(/\\s+/g, ' '));
		}
		check(assert(run.english, 'English bascule les libellés tout de suite'));
		check(assert(run.french, 'Français revient aux libellés français'));
		check(assert(run.link === '/calibration', 'le lien ouvre /calibration'));
		check(assert(run.confirm, 'l’import demande confirmation avant remplacement'));
		noteTiny('settings', run.texts);
	}

	// The figure view (`/dev/rhythm`, a still model in the play frame, in the quiet world): the
	// embedded Bravura font is loaded and draws, the figure to play and the run played under it
	// are engraved at the breath, and the cursor shows on a clicked bar but never on a muted one.
	const RHYTHM_URL = process.env.RHYTHM_URL ?? 'http://localhost:5201/dev/rhythm';
	// A text of an engraving is drawn at its own size times the drawing's zoom (its view box):
	// its size on screen is what is checked, the tab's fret numbers included.
	const texts = `[...document.querySelectorAll('body *')]
		.filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()))
		.map((el) => {
			const size = parseFloat(getComputedStyle(el).fontSize);
			const zoom = el instanceof SVGElement ? (el.getScreenCTM?.()?.a ?? 1) : 1;
			return { text: el.textContent.trim().slice(0, 60), fontSize: \`\${size * zoom}px\` };
		})`;
	const settle = `async () => {
		await document.fonts.ready;
		for (let i = 0; i < 40 && !document.querySelector('svg'); i++) {
			await new Promise((resolve) => setTimeout(resolve, 50));
		}
	}`;

	console.log('\nRythme /dev/rhythm (respiration)');
	{
		const call = await open(RHYTHM_URL);
		const run = await evaluate(
			call,
			`async () => {
				await (${settle})();
				await new Promise((resolve) => setTimeout(resolve, 200));
				const head = document.querySelector('.vf-notehead path, .vf-notehead');
				const box = head?.getBBox?.();
				const faces = [...document.fonts].filter((face) => face.family.replaceAll('"', '') === 'Bravura');
				const played = document.querySelector('[data-testid="figure-played"]');
				const next = document.querySelector('[data-testid="figure-score"][data-shows="next"]');
				return {
					quiet: document.querySelector('.play .figure-view') !== null,
					pixel: getComputedStyle(document.documentElement).getPropertyValue('--np-bg').trim(),
					check: document.fonts.check('30px Bravura'),
					loaded: faces.length > 0 && faces.every((face) => face.status === 'loaded'),
					head: box ? box.width : 0,
					svgs: document.querySelectorAll('svg').length,
					order: Boolean(played && next && next.compareDocumentPosition(played) & Node.DOCUMENT_POSITION_FOLLOWING),
					words: ['Joué', 'À jouer', 'Respiration'].filter((word) => document.body.textContent.includes(word)),
					marks: document.querySelectorAll('[data-testid="figure-mark"]').length,
					texts: ${texts}
				};
			}`
		);
		check(assert(run.check, 'document.fonts.check(« 30px Bravura ») est vrai'));
		check(assert(run.loaded, 'la police Bravura embarquée est chargée'));
		check(assert(run.head > 0, `la tête de note a une largeur (${run.head})`));
		check(assert(run.quiet, 'la vue figure est dans le monde calme'));
		check(
			assert(run.pixel === '', `aucun token Game Boy n’est déclaré (--np-bg « ${run.pixel} »)`)
		);
		check(assert(run.svgs >= 2, `la figure à jouer et la suite jouée sont gravées (${run.svgs})`));
		check(assert(run.order, 'la figure à jouer précède la suite jouée, à sa place de jeu'));
		check(assert(run.words.length === 0, `aucun mot explicatif à la respiration (${run.words})`));
		check(assert(run.marks > 0, `les marques de la suite sont dessinées (${run.marks})`));
		noteTiny('figure-breath', run.texts);
	}

	for (const [phase, shown] of [
		['play', true],
		['muted', false]
	]) {
		console.log(`\nRythme /dev/rhythm?phase=${phase}`);
		const call = await open(`${RHYTHM_URL}?phase=${phase}`);
		const run = await evaluate(
			call,
			`async () => {
				await (${settle})();
				await new Promise((resolve) => setTimeout(resolve, 200));
				return {
					svgs: document.querySelectorAll('svg').length,
					cursor: document.querySelector('[data-testid="figure-cursor"]') !== null,
					// The time signature: its digits' baselines, the staff line and the row, in the
					// engraving's own units (one line here, so the view box is the row).
					signature: (() => {
						const svg = document.querySelector('svg');
						if (!svg) return null;
						const digits = [...svg.querySelectorAll('.vf-timesignature text')].map((t) => Number(t.getAttribute('y')));
						const line = svg.querySelector('.vf-stave')?.getBBox().y ?? null;
						const row = Number((svg.getAttribute('viewBox') ?? '').split(' ')[3]);
						return { digits, line, row };
					})(),
					texts: ${texts}
				};
			}`
		);
		check(assert(run.svgs >= 1, `la figure est gravée (${run.svgs})`));
		check(
			assert(
				run.cursor === shown,
				shown ? 'le curseur suit une mesure avec clic' : 'aucun curseur pendant une mesure muette'
			)
		);
		if (phase === 'play') {
			const sig = run.signature;
			const [top, bottom] = sig?.digits ?? [];
			const half = (bottom - top) / 2;
			check(
				assert(
					sig?.digits.length === 2 && Math.abs((top + bottom) / 2 - sig.line) <= 1,
					`le chiffrage est centré sur la ligne (${sig?.digits} autour de ${sig?.line})`
				)
			);
			check(
				assert(
					top - half >= 0 && bottom + half <= sig.row,
					`le chiffrage tient dans sa rangée (${top - half} à ${bottom + half} sur ${sig?.row})`
				)
			);
		}
		noteTiny(`figure-${phase}`, run.texts);
	}

	console.log('\nRythme /dev/rhythm?phase=shift');
	{
		const call = await open(`${RHYTHM_URL}?phase=shift`);
		const run = await evaluate(
			call,
			`async () => {
				await (${settle})();
				await new Promise((resolve) => setTimeout(resolve, 300));
				const label = document.querySelector('[data-testid="figure-shift"]');
				const strip = label?.closest('.strip');
				const box = label?.getBoundingClientRect();
				const stripBox = strip?.getBoundingClientRect();
				return {
					text: label?.textContent ?? null,
					fontSize: label ? parseFloat(getComputedStyle(label).fontSize) : 0,
					inside: Boolean(box && stripBox && box.left >= stripBox.left - 1 && box.right <= stripBox.right + 1),
					texts: ${texts}
				};
			}`
		);
		check(
			assert(run.text === 'temps perdu', `« temps perdu » est écrit sur sa mesure (${run.text})`)
		);
		check(assert(run.fontSize >= 16, `« temps perdu » fait au moins 16 px (${run.fontSize})`));
		check(assert(run.inside, '« temps perdu » tient dans la largeur de la suite'));
		noteTiny('figure-shift', run.texts);
	}

	console.log('\nFigure /dev/rhythm?phase=wrong');
	{
		const call = await open(`${RHYTHM_URL}?phase=wrong`);
		const run = await evaluate(
			call,
			`async () => {
				await (${settle})();
				await new Promise((resolve) => setTimeout(resolve, 300));
				return {
					prompt: document.querySelector('[data-testid="figure-prompt"]')?.textContent ?? null,
					wrong: document.querySelectorAll('[data-testid="figure-mark"][data-kind="wrong-pitch"]').length,
					feedback: document.querySelector('[data-testid="figure-feedback"]')?.textContent ?? null,
					shape: document.querySelector('[data-testid="figure-expected"] .chord-shape') !== null,
					texts: ${texts}
				};
			}`
		);
		check(
			assert(run.prompt?.includes('Do'), `la consigne est au-dessus de la figure (${run.prompt})`)
		);
		check(assert(run.wrong === 2, `les fausses notes ont leur marque (${run.wrong})`));
		check(
			assert(
				run.feedback?.includes('Mesure 1, temps 2 : A au lieu de G'),
				`les fausses notes sont dites par mesure et temps (${run.feedback})`
			)
		);
		check(assert(run.shape, 'la forme attendue est dessinée'));
		noteTiny('figure-wrong', run.texts);
	}

	console.log('\nFigure /dev/rhythm?shot=written');
	{
		const call = await open(`${RHYTHM_URL}?shot=written`);
		const run = await evaluate(
			call,
			`async () => {
				await (${settle})();
				await new Promise((resolve) => setTimeout(resolve, 300));
				const score = document.querySelector('.score svg');
				const frets = [...document.querySelectorAll('.vf-tabnote text')];
				const box = (el) => el.getBoundingClientRect();
				const staff = score?.querySelector('.vf-stave');
				const tab = score?.querySelectorAll('.vf-stave')[1];
				return {
					staves: score?.querySelectorAll('.vf-stave').length ?? 0,
					clefs: score?.querySelectorAll('.vf-clef').length ?? 0,
					joined: score?.querySelectorAll('.vf-staveconnector').length ?? 0,
					frets: frets.map((t) => t.textContent),
					sharps: [...(score?.querySelectorAll('text') ?? [])].filter((t) => t.textContent.includes('\\uE262')).length,
					below: Boolean(staff && tab && box(tab).top >= box(staff).bottom - 1),
					cursor: document.querySelector('[data-testid="figure-cursor"]') !== null,
					texts: ${texts}
				};
			}`
		);
		check(
			assert(run.staves >= 2, `la portée et la tablature sont gravées (${run.staves} portées)`)
		);
		check(assert(run.joined >= 2, `la portée et la tablature sont jointes (${run.joined})`));
		check(assert(run.clefs >= 2, `clé de sol 8 et signe TAB en tête de ligne (${run.clefs})`));
		check(assert(run.below, 'la tablature est sous la portée'));
		check(
			assert(
				run.frets.join(' ') === '5 7 4 5 7 5 7 8 8 7 5 7 5 4 7 5',
				`les cases viennent de la hauteur et de la corde (${run.frets.join(' ')})`
			)
		);
		check(assert(run.sharps >= 1, `le fa dièse porte son altération (${run.sharps})`));
		check(assert(run.cursor, 'le curseur suit la figure'));
		noteTiny('figure-written', run.texts);
	}

	console.log('\nFigure /dev/rhythm?shot=flats');
	{
		const call = await open(`${RHYTHM_URL}?shot=flats`);
		const run = await evaluate(
			call,
			`async () => {
				await (${settle})();
				await new Promise((resolve) => setTimeout(resolve, 300));
				const glyphs = (glyph) =>
					[...(document.querySelectorAll('.score svg text') ?? [])].filter((t) =>
						t.textContent.includes(glyph)
					).length;
				return {
					frets: [...document.querySelectorAll('.vf-tabnote text')].map((t) => t.textContent),
					flats: glyphs('\\uE260'),
					sharps: glyphs('\\uE262'),
					texts: ${texts}
				};
			}`
		);
		check(
			assert(
				run.frets.join(' ') === '3 5 2 3 5 3 5 6 6 5 3 5 3 2 5 3',
				`les cases de la gamme de fa (${run.frets.join(' ')})`
			)
		);
		check(assert(run.flats >= 1, `le si bémol porte un bémol (${run.flats})`));
		check(assert(run.sharps === 0, `aucun dièse dans la gamme de fa (${run.sharps})`));
		noteTiny('figure-flats', run.texts);
	}

	console.log('\nFigure /dev/rhythm?shot=derived');
	{
		const call = await open(`${RHYTHM_URL}?shot=derived`);
		const run = await evaluate(
			call,
			`async () => {
				await (${settle})();
				await new Promise((resolve) => setTimeout(resolve, 300));
				const score = document.querySelector('.score svg');
				return {
					prompt: document.querySelector('[data-testid="figure-prompt"]')?.textContent ?? null,
					staves: score?.querySelectorAll('.vf-stave').length ?? 0,
					clefs: score?.querySelectorAll('.vf-clef').length ?? 0,
					frets: [...document.querySelectorAll('.vf-tabnote text')].map((t) => t.textContent),
					texts: ${texts}
				};
			}`
		);
		check(assert(run.prompt?.includes('sol‑si‑mi'), `la consigne est au-dessus (${run.prompt})`));
		check(
			assert(
				run.staves === 1 && run.clefs === 1,
				`la tablature seule, sans portée (${run.staves} portée, ${run.clefs} signe)`
			)
		);
		check(
			assert(
				run.frets.join(' ') === '5 5 3 5',
				`les cases dérivées de la forme sont écrites (${run.frets.join(' ')})`
			)
		);
		noteTiny('figure-derived', run.texts);
	}

	// The real pages, on a fresh profile: the home, the Library, every catalog routine, an
	// exercise of each kind from the Library, then a file imported in the settings.
	// Sent on a page's session: the browser's own session does not serve the Storage domain.
	{
		const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
		const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
		await send('Storage.clearDataForOrigin', { origin: APP_URL, storageTypes: 'all' }, sessionId);
		await send('Target.closeTarget', { targetId });
	}

	console.log(`\nAccueil ${APP_URL}/`);
	const homeRoutines = [];
	{
		const page = await openApp('/');
		const home = await textsOf(page);
		const blocks = await blocksOf(page);
		const body = home.text.toLocaleLowerCase('fr');
		check(
			assert(
				!home.links.some((link) => link.startsWith('Exercices')),
				'l’accueil n’a pas de bloc Exercices'
			)
		);
		check(
			assert(
				home.nav.includes('Bibliothèque'),
				`la navigation mène à la Bibliothèque (${home.nav})`
			)
		);
		check(assert(!body.includes('écart au temps'), 'l’écart au temps n’est pas affiché'));
		// A fresh profile: the routines that need nothing acquired are offered, the others not.
		for (const routine of catalogRoutines) {
			const shown = blocks.some((block) => block.title === routine.title.fr && block.button);
			if (shown) homeRoutines.push(routine);
			// Passages that open on acquired triads have no open index yet.
			const passagesClosed = routine.exercises.every(
				(id) => catalogExercises.find((e) => e.id === id)?.passages?.opens !== undefined
			);
			const expected = routine.opens === undefined && !passagesClosed;
			check(
				assert(
					shown === expected,
					`la routine « ${routine.title.fr} » est ${expected ? 'proposée' : 'absente'} (${shown ? 'proposée' : 'absente'})`
				)
			);
		}
		check(
			assert(
				blocks.every((block) => catalogRoutines.some((r) => r.title.fr === block.title)),
				`l’accueil ne liste que des routines (${blocks.map((b) => b.title).join(', ')})`
			)
		);
		noteTiny('app-home', home.texts);
		noExceptions(page, 'accueil');
		await page.close();
	}

	console.log(`\nBibliothèque ${APP_URL}/library`);
	{
		const page = await openApp('/library');
		const blocks = await blocksOf(page);
		const shown = blocks.map((block) => block.title);
		check(
			assert(
				shown.length === catalogExercises.length,
				`chaque exercice du catalogue a sa ligne (${shown.length} sur ${catalogExercises.length})`
			)
		);
		for (const exercise of catalogExercises) {
			check(assert(shown.includes(titleOf(exercise)), `« ${titleOf(exercise)} » est listé`));
		}
		// The passages exercises open on triads acquired: none on a fresh profile.
		for (const exercise of catalogExercises.filter((e) => e.passages?.opens)) {
			const block = blocks.find((b) => b.title === titleOf(exercise));
			check(
				assert(
					block && block.link === null && block.text.includes('Rien à jouer pour l’instant'),
					`« ${titleOf(exercise)} » n’a rien à jouer pour l’instant, sans lien`
				)
			);
		}
		noteTiny('app-library', (await textsOf(page)).texts);
		noExceptions(page, 'bibliothèque');
		await page.close();
	}

	console.log('\nRoutines du catalogue');
	for (const routine of catalogRoutines) {
		const offered = homeRoutines.includes(routine);
		// An offered routine starts from its block on the home; the others by their address,
		// which does not read the opening: with nothing acquired, they end on their summary.
		const page = await openApp(offered ? '/' : `/session?routine=${routine.id}`);
		if (offered) {
			check(assert(await clickBlock(page, routine.title.fr), `« ${routine.title.fr} » se lance`));
			await delay(800);
		}
		const seen = await play(page, PAST_PROMPTS, 45_000);
		check(
			assert(
				!seen.text.includes('Séance introuvable'),
				`« ${routine.title.fr} » ouvre sa séance (${seen.url})`
			)
		);
		check(
			assert(
				offered
					? seen.prompts >= 2
					: seen.prompts >= 2 ||
							seen.statuses.includes('finished') ||
							seen.url.startsWith('/summary'),
				offered
					? `« ${routine.title.fr} » est jouée au-delà de ses premières consignes (${seen.prompts}, ${seen.statuses.join(' › ')})`
					: `« ${routine.title.fr} », fermée, joue ou s’achève sans rien à demander (${seen.prompts}, ${seen.statuses.join(' › ')})`
			)
		);
		noteTiny(`app-routine-${routine.id}`, seen.texts);
		noExceptions(page, `routine ${routine.id}`);
		await page.close();
	}

	console.log('\nUn exercice de chaque sorte, depuis la Bibliothèque');
	const fromLibrary = async (title, done, timeoutMs, what) => {
		const page = await openApp('/library');
		check(assert(await clickBlock(page, title), `« ${title} » se lance depuis la Bibliothèque`));
		await delay(800);
		const seen = await play(page, done, timeoutMs);
		check(
			assert(
				eval(done)(seen),
				`« ${title} » est joué ${what} (${seen.prompts} consignes, ${seen.statuses.join(' › ')})`
			)
		);
		noteTiny(`app-exercise-${title}`, seen.texts);
		noExceptions(page, `exercice « ${title} »`);
		await page.close();
	};
	const rhythm = catalogExercises.find((e) => e.view === 'figure');
	await fromLibrary(titleOf(rhythm), PAST_BREATH, 90_000, 'au-delà de sa respiration');
	const memory = catalogExercises.find((e) => e.view === 'lane' && Array.isArray(e.items));
	await fromLibrary(
		titleOf(memory),
		PAST_PROMPTS,
		45_000,
		'en jeu libre, au-delà de ses premières consignes'
	);

	// The catalog exercise judged by the phrase verdict, shared by the legs below.
	const phrase = catalogExercises.find((e) => e.round?.policy?.verdict === 'phrase');
	const phraseTitle = titleOf(phrase);
	/** The exercise's name in English as the Library tells it. */
	const titleEnOf = (exercise) =>
		exercise.title?.en ?? catalogSkills.find((skill) => skill.id === exercise.practices)?.name.en;
	const phraseTitleEn = titleEnOf(phrase);

	console.log('\nLa phrase sur la grille, au niveau choisi, jusqu’au bilan');
	{
		const title = phraseTitle;
		const page = await openApp('/library');
		// A narrow display: the choice, the chart and the summary must hold.
		await page.call('Emulation.setDeviceMetricsOverride', {
			width: 380,
			height: 700,
			deviceScaleFactor: 2,
			mobile: false
		});
		const chosen = await evaluate(
			page.call,
			`async () => {
				const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
				const find = () => [...document.querySelectorAll('.title b')].find(
					(b) => b.textContent.trim() === ${JSON.stringify(title)}
				);
				for (let i = 0; i < 100 && !find(); i++) await wait(50);
				const row = find()?.closest('li');
				if (!row) return { found: false };
				const radios = [...row.querySelectorAll('input[type="radio"]')];
				const labels = radios.map((r) => r.getAttribute('aria-label'));
				radios[1]?.click();
				await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
				const start = [...row.querySelectorAll('a')].find((a) => a.textContent.trim() === 'Commencer');
				const href = start?.getAttribute('href') ?? null;
				const overflow = document.scrollingElement.scrollWidth - window.innerWidth;
				start?.click();
				return { found: true, labels, href, overflow };
			}`
		);
		check(assert(chosen.found, `« ${title} » a sa ligne dans la Bibliothèque`));
		check(
			assert(
				chosen.labels?.join(',') === 'Niveau 1,Niveau 2',
				`le choix numérote les niveaux à partir de 1 (${chosen.labels?.join(', ')})`
			)
		);
		check(
			assert(
				chosen.href?.includes('level=2'),
				`le niveau 2 choisi voyage dans l’adresse (${chosen.href})`
			)
		);
		check(
			assert(
				chosen.overflow <= 1,
				`la Bibliothèque tient en affichage étroit (${chosen.overflow} px de débord)`
			)
		);

		// Play: the chart follows the transport through at least two changes, then quit to the summary.
		const seen = await evaluate(
			page.call,
			`async () => {
				const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
				const status = () => document.querySelector('[data-status]')?.getAttribute('data-status') ?? 'absent';
				const button = (label) =>
					[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === label && !b.disabled);
				for (let i = 0; i < 100 && !button('Commencer'); i++) await wait(50);
				button('Commencer')?.click();
				const chords = [];
				const statuses = [];
				let last = null;
				let awaited = false;
				let recounted = false;
				const until = Date.now() + 90000;
				while (Date.now() < until) {
					const now = status();
					if (now !== last) {
						statuses.push(now);
						last = now;
					}
					const chord = document.querySelector('[data-testid="current-chord"]')?.textContent?.trim();
					if (chord && chords.at(-1) !== chord) chords.push(chord);
					if (now === 'paused') button('Reprendre')?.click();
					// The first passage has settled once the next one is counted in.
					if (now === 'awaiting') awaited = true;
					if (now === 'count-in' && awaited) recounted = true;
					if (recounted && new Set(chords).size >= 2) break;
					await wait(50);
				}
				const narrow = document.scrollingElement.scrollWidth - window.innerWidth;
				document.querySelector('a.leave')?.click();
				for (let i = 0; i < 100 && !location.pathname.startsWith('/summary'); i++) await wait(50);
				return {
					chords,
					statuses,
					narrow,
					url: location.pathname,
					text: document.body.innerText,
					texts: [...document.querySelectorAll('body *')]
						.filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()))
						.map((el) => ({ text: el.textContent.trim().slice(0, 60), fontSize: getComputedStyle(el).fontSize }))
				};
			}`
		);
		check(
			assert(
				new Set(seen.chords).size >= 2,
				`la grille suit le temps sur au moins deux changements (${[...new Set(seen.chords)].join(' → ') || 'aucun'})`
			)
		);
		check(
			assert(seen.narrow <= 1, `le jeu tient en affichage étroit (${seen.narrow} px de débord)`)
		);
		check(
			assert(seen.url.startsWith('/summary'), `le bilan s’ouvre après « Quitter » (${seen.url})`)
		);
		check(assert(seen.text.includes(title), `le bilan nomme « ${title} »`));
		check(
			assert(
				seen.text.includes('Silence') || seen.text.includes('·'),
				'le bilan détaille la phrase (silence ou attaques)'
			)
		);
		noteTiny('app-phrase-summary', seen.texts);
		noExceptions(page, 'phrase au niveau choisi');
		await page.close();
	}

	console.log('\nLes erreurs de niveau, en français puis en anglais');
	{
		// A mistyped or out-of-list level is refused in French, before anything starts.
		for (const [query, text] of [
			[`exercise=${phrase.id}&level=abc`, 'Niveau invalide'],
			[`exercise=${phrase.id}&level=0x10`, 'Niveau invalide'],
			[`exercise=${phrase.id}&level=99`, 'Niveau 99 hors liste']
		]) {
			const page = await openApp(`/session?${query}`);
			const seen = await evaluate(
				page.call,
				`async () => {
					for (let i = 0; i < 100 && !document.querySelector('[role="alert"]'); i++) {
						await new Promise((resolve) => setTimeout(resolve, 50));
					}
					return {
						text: document.querySelector('[role="alert"]')?.textContent ?? '',
						status: document.querySelector('[data-status]')?.getAttribute('data-status') ?? 'absent',
						texts: [...document.querySelectorAll('body *')]
							.filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()))
							.map((el) => ({ text: el.textContent.trim().slice(0, 60), fontSize: getComputedStyle(el).fontSize }))
					};
				}`
			);
			check(
				assert(
					seen.text.includes(text) && seen.status === 'absent',
					`"${query}" est refusé en français (« ${text} »), sans démarrer (${seen.status})`
				)
			);
			noteTiny('app-session-level-error', seen.texts);
			noExceptions(page, `erreur de niveau ${query}`);
			await page.close();
		}

		// Switch the app to English, then the same refusals and the choice speak English.
		{
			const page = await openApp('/settings');
			const switched = await evaluate(
				page.call,
				`async () => {
					const group = [...document.querySelectorAll('[role="group"]')].find(
						(g) => g.getAttribute('aria-label') === 'Langue'
					);
					const en = group ? [...group.querySelectorAll('button')].find((b) => b.textContent.trim() === 'EN') : null;
					en?.click();
					for (let i = 0; i < 100 && !document.body.innerText.includes('Language'); i++) {
						await new Promise((resolve) => setTimeout(resolve, 50));
					}
					return document.body.innerText.includes('Language');
				}`
			);
			check(assert(switched, 'les réglages passent à l’anglais'));
			noExceptions(page, 'réglages en anglais');
			await page.close();
		}
		{
			const page = await openApp('/library');
			const choice = await evaluate(
				page.call,
				`async () => {
					const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
					const find = () => [...document.querySelectorAll('.title b')].find(
						(b) => b.textContent.trim() === ${JSON.stringify(phraseTitleEn)}
					);
					for (let i = 0; i < 100 && !find(); i++) await wait(50);
					const row = find()?.closest('li');
					if (!row) return { found: false };
					const radios = [...row.querySelectorAll('input[type="radio"]')];
					const labels = radios.map((r) => r.getAttribute('aria-label'));
					const group = row.querySelector('[role="radiogroup"]')?.getAttribute('aria-label') ?? null;
					radios[1]?.click();
					await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
					const start = [...row.querySelectorAll('a')].find((a) => a.getAttribute('href')?.includes('level='));
					return { found: true, labels, group, start: start?.textContent.trim() ?? null, href: start?.getAttribute('href') ?? null };
				}`
			);
			check(
				assert(
					choice.found &&
						choice.group === 'Level' &&
						choice.labels?.join(',') === 'Level 1,Level 2',
					`le choix parle anglais (${choice.group}, ${choice.labels?.join(', ')})`
				)
			);
			check(
				assert(
					choice.start === 'Start' && choice.href?.includes('level=2'),
					`« Start » mène au niveau 2 choisi (${choice.href})`
				)
			);
			noExceptions(page, 'bibliothèque en anglais');
			await page.close();
		}
		for (const [query, text] of [
			[`exercise=${phrase.id}&level=abc`, 'Invalid level'],
			[`exercise=${phrase.id}&level=99`, 'Level 99 is out of list']
		]) {
			const page = await openApp(`/session?${query}`);
			const seen = await evaluate(
				page.call,
				`async () => {
					for (let i = 0; i < 100 && !document.querySelector('[role="alert"]'); i++) {
						await new Promise((resolve) => setTimeout(resolve, 50));
					}
					return {
						text: document.querySelector('[role="alert"]')?.textContent ?? '',
						status: document.querySelector('[data-status]')?.getAttribute('data-status') ?? 'absent'
					};
				}`
			);
			check(
				assert(
					seen.text.includes(text) && seen.status === 'absent',
					`"${query}" est refusé en anglais (« ${text} »), sans démarrer (${seen.status})`
				)
			);
			noExceptions(page, `erreur de niveau en anglais ${query}`);
			await page.close();
		}
		// Back to French for the imported-file legs that follow.
		{
			const page = await openApp('/settings');
			await evaluate(
				page.call,
				`async () => {
					const group = [...document.querySelectorAll('[role="group"]')].find(
						(g) => g.getAttribute('aria-label') === 'Language'
					);
					const fr = group ? [...group.querySelectorAll('button')].find((b) => b.textContent.trim() === 'FR') : null;
					fr?.click();
					for (let i = 0; i < 100 && !document.body.innerText.includes('Langue'); i++) {
						await new Promise((resolve) => setTimeout(resolve, 50));
					}
					return document.body.innerText.includes('Langue');
				}`
			);
			await page.close();
		}
	}

	console.log('\nFichier importé, depuis les Réglages');
	{
		const page = await openApp('/settings');
		const imported = await evaluate(
			page.call,
			`async () => {
				const input = document.querySelector('#imported-files input[type="file"]');
				if (!input) return { input: false };
				const file = new File([${JSON.stringify(JSON.stringify(IMPORTED_FILE))}], ${JSON.stringify(IMPORTED_NAME)}, { type: 'application/json' });
				const transfer = new DataTransfer();
				transfer.items.add(file);
				input.files = transfer.files;
				input.dispatchEvent(new Event('change', { bubbles: true }));
				const section = () => document.querySelector('#imported-files')?.innerText ?? '';
				for (let i = 0; i < 60 && !section().includes(${JSON.stringify(IMPORTED_NAME)}); i++) {
					await new Promise((resolve) => setTimeout(resolve, 100));
				}
				return {
					input: true,
					text: section(),
					refused: document.querySelectorAll('#imported-files .refused, #imported-files .refusal').length
				};
			}`
		);
		check(assert(imported.input, 'la section « Fichiers importés » a son champ de fichier'));
		check(
			assert(
				imported.text?.includes(IMPORTED_NAME) &&
					imported.text.includes('2 capacités, 2 exercices, 1 routine'),
				`le fichier importé est lu en entier (${imported.text?.replace(/\s+/g, ' ').slice(0, 160)})`
			)
		);
		check(assert(imported.refused === 0, `rien n’est refusé (${imported.refused})`));
		noteTiny('app-settings-imported', (await textsOf(page)).texts);
		noExceptions(page, 'réglages');
		await page.close();
	}
	{
		const page = await openApp('/library');
		const blocks = await blocksOf(page);
		for (const exercise of IMPORTED_FILE.exercises) {
			const block = blocks.find((b) => b.title === exercise.title.fr);
			check(
				assert(
					block?.link?.includes(`exercise=${exercise.id}`),
					`« ${exercise.title.fr} », importé, est listé et se joue (${block?.link})`
				)
			);
		}
		noExceptions(page, 'bibliothèque après l’import');
		await page.close();
	}
	await fromLibrary(
		IMPORTED_FILE.exercises[0].title.fr,
		PAST_BREATH,
		90_000,
		'au-delà de sa respiration'
	);
	await fromLibrary(
		IMPORTED_FILE.exercises[1].title.fr,
		PAST_PROMPTS,
		45_000,
		'au-delà de ses premiers changements'
	);
	{
		const routine = IMPORTED_FILE.routines[0];
		const page = await openApp('/');
		check(
			assert(
				await clickBlock(page, routine.title.fr),
				`« ${routine.title.fr} », importée, se lance depuis l’accueil`
			)
		);
		await delay(800);
		const seen = await play(page, PAST_PROMPTS, 45_000);
		check(
			assert(
				seen.prompts >= 2,
				`« ${routine.title.fr} » est jouée au-delà de ses premières consignes (${seen.prompts}, ${seen.statuses.join(' › ')})`
			)
		);
		noteTiny('app-imported-routine', seen.texts);
		noExceptions(page, 'routine importée');
		await page.close();
	}

	console.log('\nTextes sous 16 px');
	const seen = new Set();
	for (const row of tiny) {
		const key = `${row.page}|${row.px}|${row.text}`;
		if (seen.has(key)) continue;
		seen.add(key);
		console.log(`  FAIL  ${row.page}: ${row.px}px « ${row.text} »`);
	}
	if (seen.size === 0) console.log('  ok  aucun texte sous 16 px');

	const behaviorFailed = behavior.filter((item) => !item.ok).length;
	console.log(`\nComportement: ${behavior.length - behaviorFailed}/${behavior.length}`);
	console.log(`Lisibilité: ${seen.size} texte(s) sous ${MIN_PX}px`);
	if (behaviorFailed || seen.size) process.exitCode = 1;
} finally {
	chrome.kill();
	ws?.close();
}
