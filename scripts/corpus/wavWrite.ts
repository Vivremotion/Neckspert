/**
 * 16-bit PCM mono WAV writing for Node: the port of the corpus's `encodeWav`
 * (`src/lib/corpus/takes.ts`), whose ArrayBuffer the browser records with — here the same
 * bytes land in a Buffer on disk. Floats clamp into [-1, 1]; no normalization.
 */
import { writeFileSync } from 'node:fs';

export function encodeWav(samples: Float32Array, sampleRate: number): Buffer {
	const buffer = Buffer.alloc(44 + samples.length * 2);
	const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
	const ascii = (offset: number, text: string) => {
		for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
	};
	ascii(0, 'RIFF');
	view.setUint32(4, 36 + samples.length * 2, true);
	ascii(8, 'WAVE');
	ascii(12, 'fmt ');
	view.setUint32(16, 16, true);
	view.setUint16(20, 1, true);
	view.setUint16(22, 1, true);
	view.setUint32(24, sampleRate, true);
	view.setUint32(28, sampleRate * 2, true);
	view.setUint16(32, 2, true);
	view.setUint16(34, 16, true);
	ascii(36, 'data');
	view.setUint32(40, samples.length * 2, true);
	for (let i = 0; i < samples.length; i++) {
		const s = Math.max(-1, Math.min(1, samples[i]));
		view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
	}
	return buffer;
}

export function writeWav(path: string, samples: Float32Array, sampleRate: number): void {
	writeFileSync(path, encodeWav(samples, sampleRate));
}
