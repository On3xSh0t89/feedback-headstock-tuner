import test from 'node:test';
import assert from 'node:assert/strict';
import { safeOffsets, tuningName, targetsFor, needsTuning, mergeOffsets, spokenName, presetsFrom, createSession } from '../src/core.js';
import { detectPitch, RANGE } from '../src/pitch.js';

const E = [0, 0, 0, 0];
const hz = (m, c = 0) => 440 * 2 ** ((m - 69 + c / 100) / 12);
// Hold one pitch for `ms`, then return the last state.
function play(s, f, ms, clock) {
    let st; const end = clock.t + ms;
    while (clock.t < end) { clock.t += 40; st = s.feed(f, clock.t); }
    return st;
}
const start = (off = E, from = E) => ({ s: createSession({ targets: targetsFor(off, 440), from: targetsFor(from, 440).map(t => t.hz) }), c: { t: 0 } });

test('offsets above +2 drop an octave, never up', () => {
    assert.deepEqual(safeOffsets([7, 7, 7, 7]), { offsets: [-5, -5, -5, -5], folded: true });
    assert.deepEqual(safeOffsets([5, 7, 7, 7]).offsets, [-7, -5, -5, -5]);
    assert.deepEqual(safeOffsets([7, 7, 12, 12]).offsets, [-5, -5, 0, 0]);
    assert.deepEqual(safeOffsets([-1, 1, 1, 1]), { offsets: [-1, 1, 1, 1], folded: false });
    for (let o = -12; o <= 36; o++) assert.ok(safeOffsets([o]).offsets[0] <= 2);
});
test('tuning names', () => {
    assert.equal(tuningName(E), 'E Standard');
    assert.equal(tuningName([-1, -1, -1, -1]), 'Eb Standard');
    assert.equal(tuningName([-2, 0, 0, 0]), 'Drop D');
    assert.equal(tuningName([-5, -5, -5, -5]), 'B Standard');
    assert.equal(tuningName([0, 0, 0, 0, 0]), 'B Standard (5-string)');
    assert.equal(tuningName([-2, -1, 0, 0]), 'Custom (D Ab D G)');
});
test('targets', () => {
    const t = targetsFor(E, 440);
    assert.deepEqual(t.map(x => x.name), ['E', 'A', 'D', 'G']);
    assert.ok(Math.abs(t[0].hz - 41.2034) < 0.001);
    assert.ok(Math.abs(targetsFor(E, 432)[1].hz - 54) < 0.001);
});
test('needsTuning', () => {
    assert.equal(needsTuning({ have: E, haveRef: 440, want: E, wantRef: 440 }), false);
    assert.equal(needsTuning({ have: null, haveRef: 440, want: E, wantRef: 440 }), false);
    assert.equal(needsTuning({ have: E, haveRef: 440, want: [-2, 0, 0, 0], wantRef: 440 }), true);
    assert.equal(needsTuning({ have: [0, 0, 0, 0, 0], haveRef: 440, want: E, wantRef: 440 }), false);
    assert.equal(needsTuning({ have: E, haveRef: 440, want: E, wantRef: 432 }), true);
});
test('a 4-string song on a 5-string bass leaves the low B alone', () => {
    assert.deepEqual(mergeOffsets([-1, 0, 0, 0, 0], [-2, 0, 0, 0], 5), [-1, -2, 0, 0, 0]);
    assert.deepEqual(mergeOffsets(null, [-2, 0, 0, 0], 4), [-2, 0, 0, 0]);
});
test('in-tune bass: four plucks, no second round', () => {
    const { s, c } = start(); let st;
    for (const m of [28, 33, 38, 43]) { st = play(s, hz(m, 1), 900, c); play(s, null, 400, c); }
    assert.equal(st.phase, 'done');
});
test('outside 2 cents never passes; direction is right', () => {
    const { s, c } = start();
    let st = play(s, hz(28, -3), 3000, c);
    assert.equal(st.idx, 0); assert.equal(st.inTune, false); assert.ok(Math.abs(st.cents + 3) < 0.05);
    st = play(s, hz(28, 1.5), 900, c);
    assert.equal(st.idx, 1);
});
test('a string that was out brings a final check', () => {
    const { s, c } = start(); let st;
    play(s, hz(28, -40), 500, c); st = play(s, hz(28), 900, c);
    for (const m of [33, 38, 43]) { play(s, null, 400, c); st = play(s, hz(m), 900, c); }
    assert.equal(st.phase, 'check'); assert.equal(st.idx, 0); assert.deepEqual(st.done, [false, false, false, false]);
    for (const m of [28, 33, 38, 43]) { play(s, null, 400, c); st = play(s, hz(m, 2.6), 900, c); }
    assert.equal(st.phase, 'done');
});
test('the last string ringing on is not called wrong; playing it again is', () => {
    const { s, c } = start();
    let st = play(s, hz(28), 1600, c);
    assert.equal(st.idx, 1); assert.equal(st.wrong, null); assert.equal(st.cents, null);
    play(s, null, 500, c); st = play(s, hz(28), 900, c);
    assert.equal(st.wrong, 0); assert.equal(st.cents, null);
});
test('tuning down three semitones: the E string is itself, not the high one', () => {
    const { s, c } = start([-3, -3, -3, -3]);
    const st = play(s, hz(28), 900, c);
    assert.equal(st.wrong, null); assert.ok(Math.abs(st.cents - 300) < 0.1);
});
test('Drop D: the D string is not accepted for the low D', () => {
    const { s, c } = start([-2, 0, 0, 0]);
    const st = play(s, hz(38), 900, c);
    assert.equal(st.wrong, 2); assert.equal(st.idx, 0);
});
test('an octave slip still reads as the right string', () => {
    const { s, c } = start();
    const st = play(s, hz(28, 10) * 2, 600, c);
    assert.equal(st.wrong, null); assert.ok(Math.abs(st.cents - 10) < 0.1);
});
test('jump, then finish the strings that are left', () => {
    const { s, c } = start();
    s.jump(2); let st = play(s, hz(38), 900, c); assert.equal(st.idx, 3);
    play(s, null, 400, c); st = play(s, hz(43), 900, c); assert.equal(st.idx, 0);
});
test('silence and rubbish readings are harmless', () => {
    const { s, c } = start();
    for (const f of [null, 0, NaN, -5, Infinity]) { const st = play(s, f, 200, c); assert.equal(st.cents, null); assert.equal(st.idx, 0); }
});
test('pitch detection: within 0.1 cent on clean strings, quiet ones and both sample rates', () => {
    for (const sr of [44100, 48000]) for (const f0 of [23.12, 30.868, 41.203, 55, 73.416, 97.999]) for (const amp of [0.4, 0.02]) {
        const x = Float32Array.from({ length: 4096 }, (_, i) => { const t = 2 * Math.PI * f0 * i / sr; return amp * (0.5 * Math.sin(t + 1) + 0.35 * Math.sin(2 * t) + 0.15 * Math.sin(3 * t + 2)); });
        const r = detectPitch(x, sr);
        assert.ok(Math.abs(1200 * Math.log2(r.hz / f0)) < 0.1, `${f0}@${sr} amp ${amp}: ${r.hz}`);
    }
});
test('pitch detection: silence and noise give nothing', () => {
    assert.equal(detectPitch(new Float32Array(4096), 48000).hz, null);
    let s = 1; const n = Float32Array.from({ length: 4096 }, () => ((s = (s * 16807) % 2147483647) / 2147483647 - 0.5) * 0.4);
    assert.equal(detectPitch(n, 48000).hz, null);
});

const G = [0, 0, 0, 0, 0, 0], GUITAR = [40, 45, 50, 55, 59, 64];
test('guitar: targets and tuning names', () => {
    assert.deepEqual(targetsFor(G, 440).map(x => x.name), ['E', 'A', 'D', 'G', 'B', 'E']);
    assert.ok(Math.abs(targetsFor(G, 440)[5].hz - 329.628) < 0.001);
    assert.equal(tuningName(G), 'E Standard');
    assert.equal(tuningName([-4, -2, -2, -2, -2, -2]), 'Drop C');
    assert.equal(tuningName([-2, 0, 0, 0, -2, -2]), 'DADGAD');
    assert.equal(tuningName([0, 0, 2, 2, 2, 0]), 'Open A');
});
test('strings that share a letter are told apart', () => {
    const names = ['E', 'A', 'D', 'G', 'B', 'E'];
    assert.deepEqual(names.map((_, i) => spokenName(names, i)), ['low E', 'A', 'D', 'G', 'B', 'high E']);
    assert.equal(spokenName(['D', 'A', 'D', 'G', 'A', 'D'], 2), 'middle D');
    assert.equal(spokenName(['D', 'A', 'D', 'G'], 2), 'high D');
});
test("the game's tuning list, without the ones that tighten too far", () => {
    const std = targetsFor([0, 0, 0, 0, 0], 440).map(x => x.hz), up = (o) => std.map(f => f * 2 ** (o / 12));
    assert.deepEqual(presetsFrom({ Standard: std, 'High C': up(5), 'Eb Standard': up(-1), Broken: [1, 2] }, 5), [[0, 0, 0, 0, 0], [-1, -1, -1, -1, -1]]);
    assert.deepEqual(presetsFrom(undefined, 4), [[0, 0, 0, 0]]);
});
test('guitar: six plucks finish; the wrong E is named, not measured', () => {
    const { s, c } = start(G, G);
    let st = play(s, hz(64), 900, c);
    assert.equal(st.wrong, 5); assert.equal(st.cents, null);
    for (const m of GUITAR) { play(s, null, 400, c); st = play(s, hz(m, -1), 900, c); }
    assert.equal(st.phase, 'done');
});
test('guitar: every string of every common tuning is itself when tuned from standard', () => {
    for (const off of [[-1, -1, -1, -1, -1, -1], [-2, 0, 0, 0, 0, 0], [-2, -2, 0, 0, 0, -2], [-2, 0, 0, -1, -2, -2], [0, 0, 2, 2, 2, 0], [0, 2, 2, 1, 0, 0], [-2, 0, 0, 0, -2, -2], [-4, -2, -2, -2, -2, -2]]) {
        for (let i = 0; i < 6; i++) {
            const { s, c } = start(off, G); s.jump(i);
            const st = play(s, hz(GUITAR[i], off[i] ? 0 : 20), 400, c);
            assert.equal(st.wrong, null, `${off} string ${i}`);
            assert.ok(Math.abs(st.cents - (off[i] ? -100 * off[i] : 20)) < 0.1, `${off} string ${i}: ${st.cents}`);
        }
    }
});
test('guitar pitch detection: within 0.1 cent from low B to F#4', () => {
    let worst = 0;
    for (const sr of [44100, 48000]) for (const m of [35, 36, 38, 40, 45, 50, 55, 59, 64, 66]) for (const c of [-37, 0, 21]) for (const amp of [0.4, 0.02]) {
        const f0 = hz(m, c);
        const x = Float32Array.from({ length: 4096 }, (_, i) => { const t = 2 * Math.PI * f0 * i / sr; return amp * (0.5 * Math.sin(t + 1) + 0.35 * Math.sin(2 * t) + 0.15 * Math.sin(3 * t + 2)); });
        const got = detectPitch(x, sr, RANGE.guitar).hz;
        assert.ok(got, `${m}@${sr}`);
        worst = Math.max(worst, Math.abs(1200 * Math.log2(got / f0)));
    }
    assert.ok(worst < 0.1, `worst ${worst.toFixed(3)} cents`);
});
