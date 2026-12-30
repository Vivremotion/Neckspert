import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const sources = import.meta.glob(
	['/src/lib/domain/families/music/**/*.ts', '/src/lib/domain/grid/symbols.ts'],
	{
		query: '?raw',
		import: 'default',
		eager: true
	}
) as Record<string, string>;

function forbidden(module: ts.Expression, typeOnly = false): boolean {
	if (!ts.isStringLiteral(module)) return false;
	const path = new URL(
		module.text.replace(/^\$lib\//, '/src/lib/'),
		new URL(module.getSourceFile().fileName, 'file:///src/lib/domain/families/music/')
	).pathname
		.replace(/\.[jt]s$/, '')
		.replace(/\/(index)?$/, '');
	return (
		/\/(guitar|sets|triads)(\/|$)/.test(path) ||
		(!typeOnly && path.endsWith('/domain/families')) ||
		path.endsWith('/domain/music') ||
		/\/music\/(fretboard|naming|voicing|voicingNotes|items|confusion|formNotes|candidates)$/.test(
			path
		)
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
		const typeOnly = clause?.isTypeOnly || (!clause?.name && onlyTypes(clause?.namedBindings));
		return forbidden(node.moduleSpecifier, typeOnly);
	}
	if (ts.isExportDeclaration(node) && node.moduleSpecifier) {
		return forbidden(node.moduleSpecifier, node.isTypeOnly || onlyTypes(node.exportClause));
	}
	if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
		return forbidden(node.arguments[0]);
	}
	return ts.forEachChild(node, violatesBoundary) ?? false;
}

function offendersIn(files: Record<string, string>): string[] {
	return Object.keys(files)
		.filter((path) => !path.endsWith('.spec.ts'))
		.filter((path) =>
			violatesBoundary(ts.createSourceFile(path, files[path], ts.ScriptTarget.Latest, true))
		);
}

describe('pitch selection boundaries', () => {
	it('keeps pitch selection and chord symbol parsing free of instrument dependencies', () => {
		expect(offendersIn(sources)).toEqual([]);
	});

	it('actually scans the music folder and the chord symbols', () => {
		expect(Object.keys(sources)).toContain('/src/lib/domain/families/music/pitchClasses.ts');
		expect(Object.keys(sources)).toContain('/src/lib/domain/families/music/derivations.ts');
		expect(Object.keys(sources)).toContain('/src/lib/domain/families/music/gridChanges.ts');
		expect(Object.keys(sources)).toContain('/src/lib/domain/grid/symbols.ts');
	});

	it('flags guitar modules, the music barrel and runtime imports of the registry', () => {
		for (const source of [
			"import { notePlaces } from '../guitar/notePlaces';",
			"import { chordShapes } from '$lib/domain/families/guitar/chordShapes';",
			"import type { StringSet } from '../../music/voicing';",
			"export type { StringSet } from '../../music/voicing';",
			"import { fretLabel, stringLabel } from '../../music/naming';",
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
			expect.soft(offendersIn({ 'x.ts': source }), source).toEqual(['x.ts']);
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
