// Tuning rules. No page, no audio: everything here is tested in tests/core.test.js.

// Standard tuning, low to high, for every instrument the game offers (lib/tunings.py).
const STANDARD = {
    'bass-4': [28, 33, 38, 43],
    'bass-5': [23, 28, 33, 38, 43],
    'bass-6': [23, 28, 33, 38, 43, 48],
    'guitar-6': [40, 45, 50, 55, 59, 64],
    'guitar-7': [35, 40, 45, 50, 55, 59, 64],
    'guitar-8': [30, 35, 40, 45, 50, 55, 59, 64],
};
export const knows = (kind, count) => `${kind}-${count}` in STANDARD;
const NAMED = {
    'guitar-6': { '-2,-2,0,0,0,-2': 'Open G', '-2,0,0,-1,-2,-2': 'Open D', '0,0,2,2,2,0': 'Open A', '0,2,2,1,0,0': 'Open E', '-2,0,0,0,-2,-2': 'DADGAD' },
    'guitar-8': { '-2,-2,0,0,0,0,0,0': 'Drop A + Drop E' },
};
const NOTES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
export const MAX_UP = 2;     // semitones above standard we will ever ask for
const FINAL_CHECK_AFTER = 5; // cents: a string this far out can pull the others

// Note names for a tuning. Flats, except that a lone F# among naturals stays F#.
function noteNames(kind, offsets) {
    const names = offsets.map((o, i) => NOTES[(((STANDARD[`${kind}-${offsets.length}`][i] + o) % 12) + 12) % 12]);
    return names.some((n) => n.length > 1 && n !== 'Gb') ? names : names.map((n) => (n === 'Gb' ? 'F#' : n));
}
export const centsBetween = (hz, ref) => 1200 * Math.log2(hz / ref);

// Low tunings are often written an octave up (B E A D as "+7"). Tightening a
// string that far can snap it, so anything above MAX_UP drops by octaves.
export function safeOffsets(offsets) {
    const out = offsets.map((o) => { let n = Math.round(Number(o) || 0); while (n > MAX_UP) n -= 12; return n; });
    return { offsets: out, folded: out.some((o, i) => o !== Math.round(Number(offsets[i]) || 0)) };
}

export function tuningName(kind, offsets) {
    const n = offsets.length, named = NAMED[`${kind}-${n}`]?.[offsets];
    if (named) return named;
    const names = noteNames(kind, offsets);
    const rest = offsets.slice(1);
    if (offsets.every((o) => o === offsets[0])) return names[0] + ' Standard' + (n === (kind === 'bass' ? 4 : 6) ? '' : ` (${n}-string)`);
    if (rest.every((o) => o === rest[0]) && offsets[0] === rest[0] - 2) return 'Drop ' + names[0];
    return 'Custom (' + names.join(' ') + ')';
}

export function targetsFor(kind, offsets, refHz) {
    const base = STANDARD[`${kind}-${offsets.length}`], names = noteNames(kind, offsets);
    return offsets.map((o, i) => ({ name: names[i], hz: refHz * 2 ** ((base[i] + o - 69) / 12) }));
}

// What to call string i when others share its letter (a guitar has two E strings).
export function spokenName(names, i) {
    const same = names.map((_, j) => j).filter((j) => names[j] === names[i]);
    if (same.length < 2) return names[i];
    return (i === same[0] ? 'low ' : i === same[same.length - 1] ? 'high ' : 'middle ') + names[i];
}

// The game's own list for this instrument ({name: [hz per string]}) as offsets,
// without the ones that would mean tightening past MAX_UP.
export function presetsFrom(table, count) {
    const std = table?.Standard, out = [new Array(count).fill(0)];
    if (std?.length !== count) return out;
    for (const hz of Object.values(table)) {
        const o = hz?.length === count ? hz.map((f, i) => Math.round(12 * Math.log2(f / std[i])) + 0) : null;
        if (o && o.every((n) => Number.isFinite(n) && n <= MAX_UP) && !out.some((p) => String(p) === String(o))) out.push(o);
    }
    return out;
}

// Where the smaller string set starts inside the bigger one. Usually the extra
// strings are low ones, but a six-string bass also adds a high C.
function startOf(kind, a, b) {
    const small = STANDARD[`${kind}-${Math.min(a, b)}`], big = STANDARD[`${kind}-${Math.max(a, b)}`];
    return big.indexOf(small[0]);
}

// The part of `offsets` that a `count`-string instrument of this kind shares.
export function sharedStrings(kind, offsets, count) {
    if (offsets.length <= count) return offsets;
    const at = startOf(kind, offsets.length, count);
    return offsets.slice(at, at + count);
}

// What the strings a song uses are in now.
export function sameStrings(kind, have, count) {
    return have && have.length ? sharedStrings(kind, have, count) : new Array(count).fill(0);
}

export function needsTuning({ kind, have, haveRef, want, wantRef }) {
    const mine = sameStrings(kind, have, want.length);
    return want.some((o, i) => o !== mine[i]) || Math.abs(centsBetween(wantRef, haveRef)) > 10;
}

export function mergeOffsets(kind, have, want, stringCount) {
    const full = have && have.length === stringCount ? have.slice() : new Array(stringCount).fill(0);
    full.splice(startOf(kind, want.length, stringCount), want.length, ...want);
    return full;
}

const near = (hz, ref, cents) => Math.abs(centsBetween(hz, ref)) <= cents;

/**
 * One tuning run. `targets` = [{name, hz}], `from` = the pitch each string is
 * believed to be at now. feed(hz | null, ms) returns the state to draw.
 */
export function createSession({ targets, from, tol = 2, checkTol = 3, holdMs = 500 }) {
    const n = targets.length;
    let phase = 'tune', idx = 0, done = new Array(n).fill(false), moved = false;
    let seen = new Array(n).fill(false);
    let recent = [];          // [{t, c}] readings for the current string
    let soundAt = null, inSince = null, wrongSince = null, wrongIdx = null;
    let ringing = null, quietSince = null;

    function reset() { recent = []; soundAt = null; inSince = null; wrongSince = null; wrongIdx = null; }

    function snapshot(cents, wrong, t) {
        const limit = phase === 'check' ? checkTol : tol;
        return {
            phase, idx, done: done.slice(), cents, wrong,
            inTune: cents !== null && Math.abs(cents) <= limit,
            hold: inSince === null ? 0 : Math.min(1, (t - inSince) / holdMs),
        };
    }

    function advance() {
        done[idx] = true;
        ringing = idx; quietSince = null;
        reset();
        if (done.every(Boolean)) {
            if (phase === 'tune' && moved) { phase = 'check'; done = new Array(n).fill(false); idx = 0; }
            else phase = 'done';
            return;
        }
        do { idx = (idx + 1) % n; } while (done[idx]);
    }

    // Which other string is this? Finished strings sit at their target, the rest
    // where they were before.
    function otherString(hz) {
        const own = near(hz, targets[idx].hz, 150) || near(hz, from[idx], 100);
        if (own) return null;
        let best = null, bestDist = 60;
        for (let j = 0; j < n; j++) {
            if (j === idx) continue;
            for (const ref of (done[j] || phase === 'check' ? [targets[j].hz] : [targets[j].hz, from[j]])) {
                const d = Math.abs(centsBetween(hz, ref));
                if (d < bestDist) { bestDist = d; best = j; }
            }
        }
        return best;
    }

    // An octave slip from the detector is folded back only when it then lands
    // close to where this string can really be.
    function centsFor(hz) {
        for (const oct of [0.5, 2]) {
            if (near(hz * oct, targets[idx].hz, 60) || near(hz * oct, from[idx], 60)) return centsBetween(hz * oct, targets[idx].hz);
        }
        return centsBetween(hz, targets[idx].hz);
    }

    function feed(hz, t) {
        if (phase === 'done') return snapshot(null, null, t);
        if (!(hz > 0) || !Number.isFinite(hz)) {
            if (quietSince === null) quietSince = t;
            if (t - quietSince >= 300) ringing = null;
            reset();
            return snapshot(null, null, t);
        }
        quietSince = null;

        const other = otherString(hz);
        if (other !== null) {
            recent = []; soundAt = null; inSince = null;
            if (other === ringing) return snapshot(null, null, t);
            if (wrongIdx !== other) { wrongIdx = other; wrongSince = t; }
            return snapshot(null, t - wrongSince >= 300 ? other : null, t);
        }
        wrongIdx = null; ringing = null;

        const c = centsFor(hz);
        if (soundAt === null) soundAt = t;
        if (t - soundAt < 120) return snapshot(null, null, t); // the pluck itself is never in tune
        if (recent.length && Math.abs(c - recent[recent.length - 1].c) > 50) { recent = []; inSince = null; }
        recent.push({ t, c });
        recent = recent.filter((r) => t - r.t <= 250);
        const sorted = recent.map((r) => r.c).sort((a, b) => a - b);
        const mid = sorted.length >> 1;
        const cents = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
        if (recent.length < 3) return snapshot(cents, null, t);

        if (phase === 'tune' && !seen[idx]) { seen[idx] = true; if (Math.abs(cents) > FINAL_CHECK_AFTER) moved = true; }
        if (Math.abs(cents) > (phase === 'check' ? checkTol : tol)) { inSince = null; return snapshot(cents, null, t); }
        if (inSince === null) inSince = t;
        if (t - inSince >= holdMs) { advance(); return snapshot(null, null, t); }
        return snapshot(cents, null, t);
    }

    return {
        feed,
        jump(i) { if (phase === 'done' || !(i >= 0 && i < n)) return; done[i] = false; idx = i; ringing = null; reset(); },
        state: () => snapshot(null, null, 0),
    };
}
