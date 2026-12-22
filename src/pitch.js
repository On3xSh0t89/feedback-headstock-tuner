// YIN pitch detection, limited to the range of the instrument.
export const RANGE = { bass: [22, 420], guitar: [30, 700] }; // Hz
const DIP = 0.15, QUIET = 0.004;

export function detectPitch(x, sampleRate, [lowest, highest] = RANGE.bass) {
    let sum = 0;
    for (let i = 0; i < x.length; i++) sum += x[i] * x[i];
    const rms = Math.sqrt(sum / x.length);
    if (rms < QUIET) return { hz: null, rms };

    const maxLag = Math.min(Math.ceil(sampleRate / lowest), Math.floor(x.length * 0.6));
    const minLag = Math.max(2, Math.floor(sampleRate / highest));
    const win = x.length - maxLag - 1;
    const raw = new Float64Array(maxLag + 2), norm = new Float64Array(maxLag + 2);
    norm[0] = 1;
    let running = 0;
    for (let lag = 1; lag <= maxLag + 1; lag++) {
        let d = 0;
        for (let i = 0; i < win; i++) { const e = x[i] - x[i + lag]; d += e * e; }
        raw[lag] = d; running += d;
        norm[lag] = running > 0 ? d * lag / running : 1;
    }
    // First dip under the threshold is the period; deeper ones further out are octaves down.
    let best = -1;
    for (let lag = minLag; lag <= maxLag; lag++) {
        if (norm[lag] < DIP) {
            while (lag < maxLag && norm[lag + 1] < norm[lag]) lag++;
            best = lag; break;
        }
    }
    if (best < 0) return { hz: null, rms };
    // Between-sample position, from the un-normalised curve (the normalised one leans).
    const a = raw[best - 1], b = raw[best], c = raw[best + 1], curve = a - 2 * b + c;
    let shift = curve > 0 ? (a - c) / (2 * curve) : 0;
    if (!(Math.abs(shift) <= 1)) shift = 0;
    return { hz: sampleRate / (best + shift), rms };
}
