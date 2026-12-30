import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const sources = import.meta.glob('./{pitchClasses,derivations}.ts', {
	query: '?raw',
	import: 'default',
	eager: true
}) as Record<string, string>;

function forbidden(specifier: string): boolean {
	const path = new URL(
		specifier.replace(/^\$lib\//, '/src/lib/'),
		'file:///src/lib/domain/families/music/'
	).pathname
		.replace(/\.[jt]s$/, '')
		.replace(/\/(index)?$/, '');
	return (
		/\/(guitar|sets|triads)(\/|$)/.test(path) ||
		/\/domain\/(families|music)$/.test(path) ||
		/\/music\/(fretboard|voicing|voicingNotes|items|confusion|formNotes|candidates)$/.test(path)
	);
}

function onlyTypes(bindings: ts.NamedImportBindings | ts.NamedExportBindings | undefined) {
	return (
		bindings &&
		(ts.isNamedImports(bindings) || ts.isNamedExports(bindings)) &&
		bindings.elements.length > 0 &&
		bindings.elements.every((item) => item.isTypeOnly)
	);
}

function violatesBoundary(node: ts.Node): boolean {
	if (ts.isImportDeclaration(node)) {
		const clause = node.importClause;
		if (clause?.isTypeOnly || (!clause?.name && onlyTypes(clause?.namedBindings))) return false;
		return ts.isStringLiteral(node.moduleSpecifier) && forbidden(node.moduleSpecifier.text);
	}
	if (ts.isExportDeclaration(node) && node.moduleSpecifier) {
		if (node.isTypeOnly || onlyTypes(node.exportClause)) return false;
		return ts.isStringLiteral(node.moduleSpecifier) && forbidden(node.moduleSpecifier.text);
	}
	if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
		return ts.isStringLiteral(node.arguments[0]) && forbidden(node.arguments[0].text);
	}
	return ts.forEachChild(node, violatesBoundary) ?? false;
}

function offendersIn(files: Record<string, string>): string[] {
	return Object.keys(files).filter((path) =>
		violatesBoundary(ts.createSourceFile(path, files[path], ts.ScriptTarget.Latest))
	);
}

describe('pitch selection boundaries', () => {
	it('scans both modules and finds no instrument dependencies', () => {
		expect(Object.keys(sources).sort()).toEqual(['./derivations.ts', './pitchClasses.ts']);
		expect(offendersIn(sources)).toEqual([]);
	});

	it('flags guitar modules, the music barrel and runtime imports of the registry', () => {
		for (const source of [
			"import { notePlaces } from '../guitar/notePlaces';",
			"import { chordShapes } from '$lib/domain/families/guitar/chordShapes';",
			"import { midiOnString } from '../../music/fretboard';",
			"import { parseVoicingKey } from '$lib/domain/music/voicing';",
			"import { chordTones } from '../../music';",
			"import { chordTones } from '$lib/domain/music/index';",
			"import { familyNamed } from '..';",
			"import type { Family } from '..'; import { familyNamed } from '../index';",
			"import { type Family, FAMILIES } from '../index';",
			"import { FAMILIES } from '$lib/domain/families';",
			"import '$lib/domain/families/index';",
			"export { familyNamed } from '../index';",
			"const families = import('../index');"
		]) {
			expect(offendersIn({ 'x.ts': source }), source).toEqual(['x.ts']);
		}
	});

	it('allows registry types and pure music modules', () => {
		const source = `
			import type { IndexDerivation } from '../index';
			import { type Family } from '$lib/domain/families';
			export { type IndexContext } from '../index';
			import { chordTones } from '../../music/chord';
		`;
		expect(offendersIn({ 'x.ts': source })).toEqual([]);
	});
});
