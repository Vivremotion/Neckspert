import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte';
import { afterEach, describe, expect, it } from 'vitest';
import type { LibraryEntry } from '$lib/application/app';
import { i18n } from '$lib/i18n/index.svelte';
import LibraryScreen from './LibraryScreen.svelte';

afterEach(() => {
	cleanup();
	i18n.locale = 'fr';
});

function entry(exerciseId: string, over: Partial<LibraryEntry> = {}): LibraryEntry {
	return {
		exerciseId,
		title: { fr: `Titre ${exerciseId}`, en: `Title ${exerciseId}` },
		routines: [],
		playable: true,
		selectableLevels: null,
		...over
	};
}

const rows = () => within(screen.getByRole('list', { name: 'Exercices' })).getAllByRole('listitem');

describe('LibraryScreen', () => {
	it('says there is no exercise when none is registered, in French and in English', () => {
		render(LibraryScreen, { props: { entries: [] } });
		expect(screen.getByText('Aucun exercice.')).toBeTruthy();
		expect(screen.queryByRole('list', { name: 'Exercices' })).toBeNull();
		cleanup();
		i18n.locale = 'en';
		render(LibraryScreen, { props: { entries: [] } });
		expect(screen.getByText('No exercises.')).toBeTruthy();
	});

	it('is a page titled Bibliothèque, a row per exercise in the order given', () => {
		render(LibraryScreen, { props: { entries: [entry('b'), entry('a'), entry('c')] } });
		expect(screen.getByRole('heading', { level: 1, name: 'Bibliothèque' })).toBeTruthy();
		expect(rows().map((row) => row.querySelector('b')?.textContent)).toEqual([
			'Titre b',
			'Titre a',
			'Titre c'
		]);
	});

	it('leads a playable exercise to its session alone, with the session’s minutes', () => {
		render(LibraryScreen, { props: { entries: [entry('my exercise')] } });
		const link = screen.getByRole('link', { name: /Titre my exercise/ });
		expect(link.getAttribute('href')).toBe('/session?exercise=my%20exercise');
		expect(rows()[0].textContent).toContain('5 min');
	});

	it('tells the routines that list it, small under its title', () => {
		render(LibraryScreen, {
			props: {
				entries: [
					entry('a', {
						routines: [
							{ fr: 'Apprentissage', en: 'Learn' },
							{ fr: 'Triades', en: 'Triads' }
						]
					}),
					entry('b')
				]
			}
		});
		const [a, b] = rows();
		expect(a.querySelector('.why')?.textContent).toBe('Apprentissage, Triades');
		expect(b.querySelector('.why')).toBeNull();
	});

	it('lists an exercise with nothing to play without its link', () => {
		render(LibraryScreen, { props: { entries: [entry('a', { playable: false })] } });
		expect(screen.queryByRole('link')).toBeNull();
		expect(rows()[0].querySelector('.why')?.textContent).toBe('Rien à jouer pour l’instant');
		expect(rows()[0].querySelector('.duration')).toBeNull();
	});

	it('speaks the player’s language', () => {
		i18n.locale = 'en';
		render(LibraryScreen, {
			props: {
				entries: [
					entry('a', { routines: [{ fr: 'Triades', en: 'Triads' }] }),
					entry('b', { playable: false })
				]
			}
		});
		expect(screen.getByRole('heading', { level: 1, name: 'Library' })).toBeTruthy();
		const list = within(screen.getByRole('list', { name: 'Exercises' })).getAllByRole('listitem');
		expect(list.map((row) => row.querySelector('.why')?.textContent)).toEqual([
			'Triads',
			'Nothing to play for now'
		]);
		expect(list[0].querySelector('b')?.textContent).toBe('Title a');
	});

	describe('a level choice', () => {
		it('is offered only on a playable exercise with manual levels, the first chosen', () => {
			render(LibraryScreen, {
				props: {
					entries: [
						entry('auto'),
						entry('manual', { selectableLevels: 3 }),
						entry('resting', { playable: false, selectableLevels: 2 })
					]
				}
			});
			const groups = screen.getAllByRole('radiogroup');
			expect(groups).toHaveLength(1);
			expect(groups[0].getAttribute('aria-label')).toBe('Niveau');
			const radios = within(groups[0]).getAllByRole('radio');
			expect(radios.map((radio) => radio.getAttribute('value'))).toEqual(['1', '2', '3']);
			expect(radios.map((radio) => radio.getAttribute('aria-label'))).toEqual([
				'Niveau 1',
				'Niveau 2',
				'Niveau 3'
			]);
			expect((radios[0] as HTMLInputElement).checked).toBe(true);
			expect((radios[1] as HTMLInputElement).checked).toBe(false);
			// The other entries keep their plain link or none.
			expect(screen.getByRole('link', { name: /Titre auto/ }).getAttribute('href')).toBe(
				'/session?exercise=auto'
			);
			expect(screen.queryByRole('link', { name: /Titre resting/ })).toBeNull();
		});

		it('leads to the session at the level picked, the first by default', async () => {
			render(LibraryScreen, {
				props: { entries: [entry('manual', { selectableLevels: 2 })] }
			});
			const start = () => screen.getByRole('link', { name: 'Commencer' });
			expect(start().getAttribute('href')).toBe('/session?exercise=manual&level=1');
			await fireEvent.click(screen.getByRole('radio', { name: 'Niveau 2' }));
			expect(start().getAttribute('href')).toBe('/session?exercise=manual&level=2');
			await fireEvent.click(screen.getByRole('radio', { name: 'Niveau 1' }));
			expect(start().getAttribute('href')).toBe('/session?exercise=manual&level=1');
		});

		it('is a native radio group, reachable and operable from the keyboard', () => {
			render(LibraryScreen, {
				props: { entries: [entry('manual', { selectableLevels: 2 })] }
			});
			const group = screen.getByRole('radiogroup', { name: 'Niveau' });
			const radios = within(group).getAllByRole('radio');
			for (const radio of radios) {
				expect(radio.tagName).toBe('INPUT');
				expect(radio.getAttribute('type')).toBe('radio');
				// Native radios of one name: the browser moves the choice with the arrow keys.
				expect(radio.getAttribute('name')).toBe(radios[0].getAttribute('name'));
				expect((radio as HTMLInputElement).tabIndex).toBeGreaterThanOrEqual(0);
			}
		});

		it('speaks the choice in the player’s language', () => {
			i18n.locale = 'en';
			render(LibraryScreen, {
				props: { entries: [entry('manual', { selectableLevels: 2 })] }
			});
			expect(screen.getByRole('radiogroup', { name: 'Level' })).toBeTruthy();
			expect(screen.getByRole('radio', { name: 'Level 2' })).toBeTruthy();
			expect(screen.getByRole('link', { name: 'Start' }).getAttribute('href')).toBe(
				'/session?exercise=manual&level=1'
			);
		});
	});
});
