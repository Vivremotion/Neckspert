import { defineMessages } from '$lib/i18n/index.svelte';

export const sessionPageMessages = defineMessages({
	fr: {
		home: 'Retour à l’accueil',
		notFound: 'Séance introuvable',
		invalidLevel: (raw: string) => `Niveau invalide dans l’adresse : « ${raw} »`,
		noLevelChoice: 'Cet exercice ne propose pas de niveau à choisir',
		levelOutOfList: (level: number, count: number) =>
			`Niveau ${level} hors liste : les niveaux vont de 1 à ${count}`
	},
	en: {
		home: 'Back home',
		notFound: 'Session not found',
		invalidLevel: (raw: string) => `Invalid level in the address: "${raw}"`,
		noLevelChoice: 'This exercise offers no level to choose',
		levelOutOfList: (level: number, count: number) =>
			`Level ${level} is out of list: levels run from 1 to ${count}`
	}
});
