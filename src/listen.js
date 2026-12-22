// Live pitch readings. Calls onHz(hz | null) about 25 times a second; returns stop().
const FRAME = 4096, EVERY_MS = 40, STUCK_MS = 600;

export function listen(onHz, range) {
    let stopped = false, timer = null, worker = null, offFrames = null;

    // Without the desktop engine, use what the built-in tuner already hears.
    function useBuiltInReadings() {
        const bus = window.feedBack;
        if (stopped || offFrames || !bus?.on) return;
        const onFrame = (e) => { const d = e?.detail || e; onHz(d?.hasSignal && d.freq > 0 ? d.freq : null); };
        bus.on('tuner:frame', onFrame);
        offFrames = () => bus.off?.('tuner:frame', onFrame);
    }

    async function useEngine() {
        const audio = window.feedBackDesktop?.audio;
        if (typeof audio?.getRawAudioFrame !== 'function' || !(await audio.isAvailable?.())) return false;
        if (stopped) return true;
        if (!(await audio.isAudioRunning?.())) await audio.startAudio?.();
        const rate = Number(await audio.getSampleRate?.()) || 48000;
        if (stopped) return true;

        let busySince = 0;
        worker = new Worker(new URL('./pitch-worker.js', import.meta.url), { type: 'module' });
        worker.onmessage = (e) => { busySince = 0; if (!stopped) onHz(e.data.hz); };
        worker.onerror = (e) => {
            console.error('[headstock tuner] pitch worker failed', e.message || e);
            clearInterval(timer); worker?.terminate(); worker = null;
            useBuiltInReadings();
        };
        timer = setInterval(async () => {
            if (!worker || (busySince && Date.now() - busySince < STUCK_MS)) return;
            busySince = Date.now();
            try {
                const x = await audio.getRawAudioFrame(FRAME);
                if (!worker || !(x instanceof Float32Array) || x.length < FRAME) { busySince = 0; return; }
                worker.postMessage({ samples: x.slice(), sampleRate: rate, range }); // copy: the engine may reuse its buffer
            } catch (_) { busySince = 0; }
        }, EVERY_MS);
        return true;
    }

    useEngine()
        .catch((e) => { console.warn('[headstock tuner] engine audio unavailable', e); return false; })
        .then((ok) => { if (!ok) useBuiltInReadings(); });

    return () => { stopped = true; clearInterval(timer); worker?.terminate(); worker = null; offFrames?.(); offFrames = null; };
}
