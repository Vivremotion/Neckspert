/** Heuristic: browsers expose no built-in flag, only a label (the MacBook mic, a "built-in" one). */
export function isBuiltInMicLabel(label: string): boolean {
	return /macbook|built-?in|internal|intégr|interne/i.test(label);
}

export function scaleSamples(samples: Float32Array, gain: number): Float32Array {
	const out = new Float32Array(samples.length);
	for (let i = 0; i < samples.length; i++) {
		const value = samples[i] * gain;
		out[i] = value > 1 ? 1 : value < -1 ? -1 : value;
	}
	return out;
}
