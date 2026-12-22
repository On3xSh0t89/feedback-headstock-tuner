import { MAX_UP, safeOffsets, tuningName, targetsFor, needsTuning, mergeOffsets, sameStrings, spokenName, presetsFrom, centsBetween, createSession } from './core.js';
import { RANGE } from './pitch.js';
import { listen } from './listen.js';
import { createView } from './view.js';

const AUTO_KEY = 'headstock_tuner_auto', TOPBAR_KEY = 'headstock_tuner_topbar';
const FALLBACK_COLORS = ['#e23b3b', '#e0c21f', '#2f9be0', '#ee8a26', '#58c46b', '#a259d9'];

window.headstockTuner?.destroy?.(); // the game may load a newer version over this one
const undo = [];
const bus = window.feedBack;
let tuner = null;          // the open screen
let freshLoad = false;     // a song is loading (not just a part switch)
let skipped = null;        // tuning the player chose to skip
let builtInOpens = false;  // the built-in tuner is set to open by itself
let gameTunings = {};      // the game's tuning list, by instrument

const on = (name, fn) => { bus?.on?.(name, fn); undo.push(() => bus?.off?.(name, fn)); };
const inPlayer = () => !!document.getElementById('player')?.classList.contains('active');
// Holding a song in a multiplayer room would put the players out of step.
const inRoom = () => { try { return !!sessionStorage.getItem('mp_session'); } catch (_) { return false; } };
const stored = (key) => { try { return localStorage.getItem(key); } catch (_) { return null; } };
const store = (key, on) => { try { localStorage.setItem(key, on ? 'on' : 'off'); } catch (_) { /* storage blocked */ } };
const autoOn = () => stored(AUTO_KEY) !== 'off';
const topBarOn = () => stored(TOPBAR_KEY) === 'on';

// ── What the instrument is in, and what the song wants ─────────────────────
// null = one this screen can't draw or tune; the built-in tuner takes it.
function myInstrument() {
    const w = bus?.workingTuning?.get?.();
    if (!w || !(w.instrument === 'bass' ? [4, 5] : [6]).includes(w.stringCount)) return null;
    // A five-string with a high C is a different set of strings, not a tighter low B.
    if (w.offsets?.some((o) => o > MAX_UP)) return null;
    return { kind: w.instrument, count: w.stringCount, offsets: w.offsets, ref: Number(w.referencePitch) || 440 };
}

function songWants(inst) {
    const info = window.highway?.getSongInfo?.() || bus?.currentSong;
    if (!info?.tuning?.length) return null;
    const ctx = bus.songTuningContext?.(info) || info;
    if (!!bus.isBassArrangement?.(ctx) !== (inst.kind === 'bass')) return null;
    const count = bus.effectiveStringCount?.(info.tuning, ctx) || info.tuning.length;
    if (!(inst.kind === 'bass' ? [4, 5] : [6, 7, 8]).includes(count)) return null;
    const { offsets, folded } = safeOffsets(info.tuning.slice(0, count));
    // A small offset means the recording isn't at A440. Whole octaves are a
    // charting trick for low tunings, so only the remainder matters.
    let shift = Number(info.centOffset) || 0;
    shift -= 1200 * Math.round(shift / 1200);
    if (Math.abs(shift) > 100) shift = 0;
    return {
        offsets: offsets.slice(-inst.count), folded, count, tooMany: count > inst.count, capo: Number(info.capo) || 0,
        ref: shift ? 440 * 2 ** (shift / 1200) : inst.ref,
    };
}

function colours(count) {
    const c = window.highway?.getStringColors?.() || [];
    const pick = (i) => c[i] || FALLBACK_COLORS[i % FALLBACK_COLORS.length];
    // Outside a song the highway holds the four-string colours, so the low B is extra.
    if (count === 5 && !inPlayer()) return [pick(4), pick(0), pick(1), pick(2), pick(3)];
    return Array.from({ length: count }, (_, i) => pick(i));
}

// ── Holding the song ───────────────────────────────────────────────────────
// The game keeps one hold and a newer one cancels the older. FeedForge Connect
// holds every song for its "ranked?" window, so share the hold: when someone
// else already has it, just make their release wait until the tuner is shut.
let othersHold = null, heldAt = 0, releaseLater = null, dropped = null;
const realHold = bus?.holdAutoplay;
if (realHold) {
    bus.holdAutoplay = () => {
        const real = realHold();
        const mine = () => { if (real === dropped) return; if (tuner) { releaseLater = real; return; } if (othersHold === real) othersHold = null; real(); };
        mine.settle = () => real.settle?.();
        othersHold = real; heldAt = performance.now();
        return mine;
    };
    undo.push(() => { bus.holdAutoplay = realHold; });
}
function holdSong() {
    if (othersHold) { othersHold.settle?.(); return () => { const r = releaseLater; releaseLater = null; if (r) { othersHold = null; r(); } }; }
    const real = realHold?.();
    real?.settle?.();
    return () => real?.();
}

// ── The screen ─────────────────────────────────────────────────────────────
function open({ inst, want, note, release, tunings, picked }) {
    close();
    const targets = targetsFor(want.offsets, want.ref);
    const now = sameStrings(inst.offsets, want.offsets.length);
    const session = createSession({ targets, from: targetsFor(now, inst.ref).map((t) => t.hz) });
    const names = colours(targets.length).map((color, i) => ({ color, name: targets[i].name, spoken: spokenName(targets.map((t) => t.name), i) }));
    const title = tuningName(want.offsets) + (Math.abs(centsBetween(want.ref, 440)) > 1 ? `, A = ${want.ref.toFixed(1)}` : '');
    const inSong = !!release || inPlayer();

    let st = session.state(), openedAt = Date.now(), heard = false, doneAt = null, steady = null;
    const skip = () => { if (release) skipped = JSON.stringify(want.offsets) + want.ref; close(true); };
    const buttons = [{ label: release ? 'Skip' : 'Close', run: skip }];
    if (inSong) buttons.unshift({ label: 'Back to library', run: backToLibrary });
    if (!release && topBarOn() && window.tuner?.enable) {
        buttons.unshift({ label: 'Standard tuner', run: () => { store(TOPBAR_KEY, false); fillSettings(); close(); window.tuner.enable(); } });
    }

    const view = createView({
        strings: names, note, tunings, picked, buttons,
        onPick: (i) => openByHand(i),
        onPeg: (i) => { session.jump(i); st = session.state(); steady = null; },
    });
    const stopListening = listen((hz) => {
        st = session.feed(hz, performance.now());
        if (hz) heard = true;
        if (st.cents !== null) steady = { ...st, at: Date.now() };
    }, RANGE[inst.kind]);

    function words(s) {
        const which = `${title}, string ${s.idx + 1} of ${targets.length}`;
        const sub = s.phase === 'check' ? `Final check, string ${s.idx + 1} of ${targets.length}` : which;
        if (s.phase === 'done') return ['All in tune', title];
        if (s.wrong !== null) return [`That's the ${names[s.wrong].spoken} string`, `Play the ${names[s.idx].spoken}. ${sub}`];
        if (s.cents === null) return [`Play the ${names[s.idx].spoken} string`, !heard && Date.now() - openedAt > 10000 ? `No sound from your ${inst.kind} yet. Check the cable and its volume.` : sub];
        if (s.inTune) return ['In tune', sub];
        return [s.cents < 0 ? 'Tighten' : 'Loosen', sub];
    }

    const timer = setInterval(() => {
        // Keep the last reading up briefly so the dial doesn't blink between frames.
        const s = st.cents === null && st.wrong === null && steady && steady.idx === st.idx && steady.phase === st.phase && Date.now() - steady.at < 250
            ? { ...steady, hold: 0 } : st;
        view.draw(s, ...words(s));
        if (st.phase === 'done' && !doneAt) { doneAt = Date.now(); publish(inst, want); }
        if (doneAt && Date.now() - doneAt > 1200) close(true);
    }, 33);

    // This screen owns the keyboard: Esc must not leave the song, Space must not start it.
    const keys = (e) => {
        e.stopImmediatePropagation();
        const control = e.target.closest?.('#headstock-tuner button, #headstock-tuner select');
        if (e.key === 'Escape') { e.preventDefault(); skip(); }
        else if (e.key === 'Tab') {
            e.preventDefault();
            const all = [...view.root.querySelectorAll('select, button')], i = all.indexOf(document.activeElement);
            all[(i + (e.shiftKey ? all.length - (i < 0 ? 0 : 1) : 1)) % all.length].focus();
        } else if (!control && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
            e.preventDefault();
            session.jump((st.idx + (e.key === 'ArrowLeft' ? 1 : targets.length - 1)) % targets.length); // pegs run right to left
            st = session.state(); steady = null;
        } else if (!control) e.preventDefault();
    };
    window.addEventListener('keydown', keys, true);
    const before = document.activeElement;
    view.root.focus();

    tuner = { shut(play) {
        clearInterval(timer); stopListening(); window.removeEventListener('keydown', keys, true); view.destroy();
        before?.focus?.({ preventScroll: true });
        if (play) release?.();
    } };
}

function backToLibrary() {
    dropped = othersHold; // leaving: the song must not start on the way out
    close(false);
    (bus.requestExitSong || window.closeCurrentSong)?.();
    // FeedForge's "ranked?" window would otherwise stay open over the library.
    document.querySelector('dialog[data-feedforge-setup] .ff-result-close')?.click();
}

function close(play = true) { const t = tuner; tuner = null; t?.shut(play); }

// Tell the game what the instrument is in now, so it knows which songs match.
function publish(inst, want) {
    skipped = null;
    const all = want.offsets.length === inst.count;
    try {
        bus.workingTuning.set({
            offsets: mergeOffsets(inst.offsets, want.offsets, inst.count), stringCount: inst.count, instrument: inst.kind,
            referencePitch: want.ref, source: 'headstock_tuner', ...(all ? { verifiedStrings: want.offsets.map(() => true) } : {}),
        }, { instrument: `${inst.kind}-${inst.count}`, provenance: all ? 'verified' : 'assumed' });
    } catch (e) { console.warn('[headstock tuner] could not save the tuning', e); }
}

function notes(inst, song) {
    return [
        song.folded && "This song's tuning is written an octave up, so this tunes you to the low version.",
        song.tooMany && `This song uses ${song.count} strings. Yours has ${inst.count}.`,
        song.capo > 0 && `This song uses a capo on fret ${song.capo}. Take it off to tune, then put it on.`,
    ].filter(Boolean).join(' ');
}

function openByHand(pick) {
    const inst = myInstrument();
    if (!inst) { window.tuner?.enable?.(); return; }
    const song = inPlayer() ? songWants(inst) : null;
    if (song) {
        const playing = window._juceMode ? bus.isPlaying : document.getElementById('audio')?.paused === false;
        if (playing) window.togglePlay?.();
        open({ inst, want: song, note: notes(inst, song) });
        return;
    }
    const mine = inst.offsets || new Array(inst.count).fill(0);
    const list = presetsFrom(gameTunings[`${inst.kind}-${inst.count}`], inst.count);
    let i = list.findIndex((o) => String(o) === String(mine));
    if (i < 0) { list.unshift(mine); i = 0; }
    if (pick !== undefined) i = pick;
    open({ inst, want: { offsets: list[i], ref: inst.ref }, tunings: list.map((o) => ({ name: tuningName(o) })), picked: i, note: '' });
}

// ── Before a song ──────────────────────────────────────────────────────────
let loads = 0;
on('song:loading', () => {
    close(false);
    releaseLater = null;
    if (performance.now() - heldAt > 200) othersHold = null; // left over from an earlier song
    loads++; freshLoad = true;
});
// song:loaded comes just before the game would start playing, and by then the
// tuning is known, so only songs that need it are held.
on('song:loaded', () => {
    if (!freshLoad) return;
    freshLoad = false;
    if (!autoOn() || builtInOpens || !inPlayer() || inRoom() || window.feedBackSplitscreen?.isActive?.()) return;
    const inst = myInstrument(), want = inst && songWants(inst);
    if (!want || want.folded || want.tooMany) return;
    if (!needsTuning({ have: inst.offsets, haveRef: inst.ref, want: want.offsets, wantRef: want.ref })) { skipped = null; return; }
    if (skipped === JSON.stringify(want.offsets) + want.ref) return;
    const release = holdSong();
    // After this event's other listeners, so the tuner lands on top of any window they open.
    const load = ++loads;
    setTimeout(() => {
        if (load !== loads || !inPlayer()) { release(); return; }
        try { open({ inst, want, note: notes(inst, want), release }); }
        catch (e) { console.error('[headstock tuner] could not open', e); close(false); release(); }
    }, 0);
});
on('screen:changed', () => { if (tuner && !inPlayer()) close(false); fillSettings(); });

// ── Settings, and the top bar tuner ────────────────────────────────────────
function fillSettings() {
    document.querySelectorAll('[data-headstock-auto]').forEach((b) => { b.checked = autoOn(); });
    document.querySelectorAll('[data-headstock-topbar]').forEach((b) => { b.checked = topBarOn(); });
}
const listenPage = (type, fn) => { document.addEventListener(type, fn, true); undo.push(() => document.removeEventListener(type, fn, true)); };

// The built-in tuner's gear menu lists its faces under "Visualization". It
// builds that menu on demand and only knows its own faces, so add ours to the
// list and handle it here, before the built-in tuner sees the choice.
let builtInFace = 'default';
const faces = () => document.querySelector('#tuner-plugin-ui .tuner-viz-select');
function addFace() {
    const list = faces();
    if (!list || list.querySelector('[value="headstock"]')) return;
    builtInFace = list.value;
    list.append(new Option('Headstock (full screen)', 'headstock'));
}
undo.push(() => faces()?.querySelector('[value="headstock"]')?.remove());

listenPage('change', (e) => {
    const t = e.target;
    if (t.matches?.('[data-headstock-auto]')) store(AUTO_KEY, t.checked);
    else if (t.matches?.('[data-headstock-topbar]')) store(TOPBAR_KEY, t.checked);
    else if (t === faces() && t.value === 'headstock') {
        e.stopImmediatePropagation();
        t.value = builtInFace; // the panel itself still has the face it had
        store(TOPBAR_KEY, true);
        fillSettings();
        window.tuner?.disable?.();
        openByHand();
    } else if (t === faces()) builtInFace = t.value;
});

const TUNER_BUTTONS = '[data-open-tuner], #btn-tuner-player, #tuner-toggle-btn';
listenPage('click', (e) => {
    if (e.target.closest?.('#tuner-plugin-ui')) { setTimeout(addFace, 0); return; }
    if (!e.target.closest?.(TUNER_BUTTONS) || !topBarOn() || !myInstrument()) return;
    const panel = document.getElementById('tuner-plugin-ui');
    if (panel && !panel.classList.contains('hidden')) return; // open already: let the button close it
    e.preventDefault(); e.stopImmediatePropagation();
    document.querySelector('[data-inst-menu]')?.classList.add('hidden'); // it closes on the click we just stopped
    openByHand();
});
fillSettings();

const getJson = async (url) => { try { return await (await fetch(url)).json(); } catch (_) { return null; } };
async function readGame() {
    const [config, tunings] = await Promise.all([getJson('/api/plugins/tuner/config'), getJson('/api/tunings')]);
    if (config) builtInOpens = config.autoOpenOnTuningChange === true;
    if (tunings?.tunings) gameTunings = tunings.tunings;
}
readGame();
on('song:loading', readGame);

window.headstockTuner = { open: openByHand, close, destroy() { close(false); undo.splice(0).forEach((f) => f()); } };
