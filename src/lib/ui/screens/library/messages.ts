import { defineMessages } from '$lib/i18n/index.svelte';

export const libraryMessages = defineMessages({
	fr: {
		title: 'Bibliothèque',
		exercises: 'Exercices',
		nothingToPlay: 'Rien à jouer pour l’instant',
		none: 'Aucun exercice.',
		level: 'Niveau',
		levelN: (n: number) => `Niveau ${n}`,
		start: 'Commencer'
	},
	en: {
		title: 'Library',
		exercises: 'Exercises',
		nothingToPlay: 'Nothing to play for now',
		none: 'No exercises.',
		level: 'Level',
		levelN: (n: number) => `Level ${n}`,
		start: 'Start'
	}
});
