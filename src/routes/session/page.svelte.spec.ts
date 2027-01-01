import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/svelte';
import { createFakeAppServices } from '$lib/ui/screens/calibration/fakeServices';
import type { PlaySessionController } from '$lib/application/session/contract';
import { LevelChoiceError } from '$lib/application/services/levelChoice';
import { i18n } from '$lib/i18n/index.svelte';
import { stageModel } from '$lib/ui/play/views/testing/promptStage';
import SessionHarness from './SessionHarness.svelte';

const nav = vi.hoisted(() => ({ search: '', goto: vi.fn(async () => {}) }));

afterEach(() => {
	i18n.locale = 'fr';
});

vi.mock('$app/navigation', () => ({ goto: nav.goto }));
vi.mock('$app/state', () => ({
	page: {
		get url() {
			return new URL(`http://localhost/session${nav.search}`);
		}
	}
}));

/** A controller that never plays: the page only needs to start it and read its view. */
function idleController(): PlaySessionController {
	return {
		sessionId: 's1',
		view: { status: 'idle', stage: null, briefing: null, history: [], beatsPerBar: 4 },
		timeline: { nowBeat: () => 0 },
		start: async () => {},
		pause: () => {},
		resume: () => {},
		quit: () => {},
		ready: async () => {}
	} as unknown as PlaySessionController;
}

describe('/session page, an exercise alone', () => {
	beforeEach(() => {
		nav.goto.mockClear();
	});
	afterEach(() => {
		cleanup();
	});

	it.each([['rhythm-offbeats'], ['locate-note-string']])(
		'starts the exercise the query names, in the play frame (%s)',
		async (id) => {
			nav.search = `?exercise=${id}`;
			const startExercise = vi.fn(async () => idleController());
			const startRoutine = vi.fn();
			const services = createFakeAppServices({ startExercise, startRoutine });
			render(SessionHarness, { props: { services } });
			await waitFor(() => expect(startExercise).toHaveBeenCalledWith(id));
			expect(startRoutine).not.toHaveBeenCalled();
			await waitFor(() => expect(screen.getByRole('button', { name: 'Commencer' })).toBeTruthy());
			expect(nav.goto).not.toHaveBeenCalled();
		}
	);

	it('starts the exercise at the level the address names', async () => {
		nav.search = '?exercise=grid-reading&level=2';
		const startExercise = vi.fn(async () => idleController());
		const services = createFakeAppServices({ startExercise });
		render(SessionHarness, { props: { services } });
		await waitFor(() => expect(startExercise).toHaveBeenCalledWith('grid-reading', { level: 2 }));
	});

	it.each([['?exercise=grid-reading&level=abc'], ['?exercise=grid-reading&level=0']])(
		'refuses an invalid level without starting anywhere else (%s)',
		async (search) => {
			nav.search = search;
			const startExercise = vi.fn(async () => idleController());
			const startRoutine = vi.fn(async () => idleController());
			const services = createFakeAppServices({ startExercise, startRoutine });
			render(SessionHarness, { props: { services } });
			await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
			expect(startExercise).not.toHaveBeenCalled();
			expect(startRoutine).not.toHaveBeenCalled();
			cleanup();
		}
	);

	it('tells an invalid level in the player’s language, starting nothing', async () => {
		for (const [search, locale, text] of [
			['?exercise=grid-reading&level=abc', 'fr', 'Niveau invalide dans l’adresse : « abc »'],
			['?exercise=grid-reading&level=0x10', 'fr', 'Niveau invalide dans l’adresse : « 0x10 »'],
			['?exercise=grid-reading&level=abc', 'en', 'Invalid level in the address: "abc"']
		] as const) {
			i18n.locale = locale;
			nav.search = search;
			const startExercise = vi.fn(async () => idleController());
			const services = createFakeAppServices({ startExercise });
			render(SessionHarness, { props: { services } });
			await waitFor(() => expect(screen.getByText(text)).toBeTruthy());
			expect(startExercise).not.toHaveBeenCalled();
			cleanup();
		}
		i18n.locale = 'fr';
	});

	it('tells a level out of the exercise’s list in the player’s language, starting nothing', async () => {
		for (const [locale, text] of [
			['fr', 'Niveau 99 hors liste : les niveaux vont de 1 à 2'],
			['en', 'Level 99 is out of list: levels run from 1 to 2']
		] as const) {
			i18n.locale = locale;
			nav.search = '?exercise=grid-reading&level=99';
			const startExercise = vi.fn(async () => {
				throw new LevelChoiceError('out-of-list', 'grid-reading', 99, 2);
			});
			const services = createFakeAppServices({ startExercise });
			render(SessionHarness, { props: { services } });
			await waitFor(() => expect(screen.getByText(text)).toBeTruthy());
			cleanup();
		}
		i18n.locale = 'fr';
	});

	it('tells an exercise without a level choice in the player’s language', async () => {
		nav.search = '?exercise=rhythm-offbeats&level=2';
		const startExercise = vi.fn(async () => {
			throw new LevelChoiceError('no-choice', 'rhythm-offbeats', 2, 0);
		});
		const services = createFakeAppServices({ startExercise });
		render(SessionHarness, { props: { services } });
		await waitFor(() =>
			expect(screen.getByText('Cet exercice ne propose pas de niveau à choisir')).toBeTruthy()
		);
	});

	it('keeps a technical error distinct, in its own words', async () => {
		nav.search = '?exercise=grid-reading&level=2';
		const startExercise = vi.fn(async () => {
			throw new Error('Pas d’entrée audio');
		});
		const services = createFakeAppServices({ startExercise });
		render(SessionHarness, { props: { services } });
		await waitFor(() => expect(screen.getByText('Pas d’entrée audio')).toBeTruthy());
	});

	it('ignores a level named on a routine address', async () => {
		nav.search = '?routine=notes&level=2';
		const startRoutine = vi.fn(async () => idleController());
		const startExercise = vi.fn(async () => idleController());
		const services = createFakeAppServices({ startRoutine, startExercise });
		render(SessionHarness, { props: { services } });
		await waitFor(() => expect(startRoutine).toHaveBeenCalledWith('notes', { free: false }));
		expect(startExercise).not.toHaveBeenCalled();
	});
});

describe('/session page, an address that leads nowhere', () => {
	beforeEach(() => {
		nav.goto.mockClear();
	});
	afterEach(() => {
		cleanup();
	});

	it.each([
		[''],
		['?exercise=nope'],
		['?routine=kazoo'],
		['?routine=kazoo&free=1'],
		['?kind=learn'],
		['?kind=free'],
		['?kind=exercise']
	])('says the session is not found, links home and starts nothing (%s)', async (search) => {
		nav.search = search;
		const startExercise = vi.fn(async () => idleController());
		const startRoutine = vi.fn(async () => idleController());
		const services = createFakeAppServices({ startExercise, startRoutine });
		render(SessionHarness, { props: { services } });
		await waitFor(() => expect(screen.getByText('Séance introuvable')).toBeTruthy());
		const home = screen.getByRole('link', { name: 'Retour à l’accueil' });
		expect(home.getAttribute('href')).toBe('/');
		expect(startExercise).not.toHaveBeenCalled();
		expect(startRoutine).not.toHaveBeenCalled();
		expect(nav.goto).not.toHaveBeenCalled();
	});
});

describe('/session page, when the session cannot start', () => {
	afterEach(() => {
		cleanup();
	});

	it('says why and links back home, the nav bar being hidden', async () => {
		nav.search = '?routine=notes';
		const startRoutine = vi.fn(async () => {
			throw new Error('Pas d’entrée audio');
		});
		const services = createFakeAppServices({ startRoutine });
		render(SessionHarness, { props: { services } });
		await waitFor(() => expect(screen.getByText('Pas d’entrée audio')).toBeTruthy());
		const home = screen.getByRole('link', { name: 'Retour à l’accueil' });
		expect(home.getAttribute('href')).toBe('/');
	});
});

describe('/session page, a routine', () => {
	afterEach(() => {
		cleanup();
	});

	it.each([
		['?routine=notes', 'notes', false],
		['?routine=notes&free=1', 'notes', true],
		['?routine=chords', 'chords', false],
		['?routine=chords-zone', 'chords-zone', false]
	] as const)(
		'shows the session of %s in the play frame, its instruction made ready',
		async (search, id, free) => {
			nav.search = search;
			// As the real controller does, `ready` puts its first exercise's view on stage: the frame
			// takes its world from it, whatever the session plays.
			const idle = idleController();
			const view = $state(idle.view);
			const ready = vi.fn(async () => {
				view.stage = { view: 'lane', model: stageModel() };
			});
			const startRoutine = vi.fn(async () => ({ ...idle, view, ready }));
			const services = createFakeAppServices({ startRoutine });
			const { container } = render(SessionHarness, { props: { services } });
			await waitFor(() => expect(startRoutine).toHaveBeenCalledWith(id, { free }));
			await waitFor(() => expect(container.querySelector('.play')).toBeTruthy());
			expect(ready).toHaveBeenCalled();
		}
	);

	it('renders no frame until ready() has put the first view on stage', async () => {
		nav.search = '?routine=notes';
		let finish: () => void = () => {};
		const idle = idleController();
		const view = $state(idle.view);
		const ready = vi.fn(
			() =>
				new Promise<void>((resolve) => {
					finish = () => {
						view.stage = { view: 'lane', model: stageModel() };
						resolve();
					};
				})
		);
		const startRoutine = vi.fn(async () => ({ ...idle, view, ready }));
		const services = createFakeAppServices({ startRoutine });
		const { container } = render(SessionHarness, { props: { services } });
		await waitFor(() => expect(ready).toHaveBeenCalled());
		expect(container.querySelector('.play')).toBeNull();
		finish();
		await waitFor(() => expect(container.querySelector('.play')).toBeTruthy());
	});
});
