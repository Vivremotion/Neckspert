/**
 * Node resolve hook for the harness CLI: production's `src/` imports its own modules without
 * extensions (and `replay.ts` imports the attacks directory), which bare Node ESM refuses —
 * `--experimental-transform-types` strips types but never guesses specifiers. Run the entry point
 * as:
 *
 * `node --experimental-transform-types --import ./scripts/corpus/register-extensionless.mjs
 *   scripts/corpus/evaluate.ts <corpusDir> <outDir> [--click=…] [--profile=…]`
 */
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const SUFFIXES = ['.ts', '.js', '/index.ts', '/index.js'];

/** The repo root, from this hook's own location (scripts/corpus/). */
const ROOT = fileURLToPath(new URL('../..', import.meta.url));

export async function resolve(specifier, context, nextResolve) {
	if (specifier === '$lib' || specifier.startsWith('$lib/')) {
		const target = `${ROOT}src/lib/${specifier.slice('$lib/'.length)}`;
		for (const suffix of SUFFIXES) {
			if (existsSync(`${target}${suffix}`)) {
				return { url: `file://${target}${suffix}`, shortCircuit: true };
			}
		}
	}
	try {
		return await nextResolve(specifier, context);
	} catch (error) {
		if (specifier.startsWith('.') && context.parentURL?.startsWith('file:')) {
			const parentDir = fileURLToPath(new URL('.', context.parentURL));
			for (const suffix of SUFFIXES) {
				const candidate = specifier.endsWith('/')
					? `${specifier}index${suffix}`
					: `${specifier}${suffix}`;
				if (existsSync(`${parentDir}${candidate}`)) {
					return nextResolve(`./${candidate}`, context);
				}
			}
		}
		throw error;
	}
}
