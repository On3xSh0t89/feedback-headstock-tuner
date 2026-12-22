// The picture: a still layer (room, wood) and a live layer (pegs, strings, dial).
const H = 900, NUT = 980, DIAL = 1012, GREEN = '#5fd077';
const VIEWS = 60; // widest label range drawn either side of centre, in cents, before zoom

const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const signed = (c) => { const s = Math.abs(c) >= 100 ? c.toFixed(0) : c.toFixed(1); return Number(s) > 0 ? '+' + s : Number(s) === 0 ? '0.0' : s; };

function at(r, deg, y) { const a = deg * Math.PI / 180; return `${(DIAL + r * Math.cos(a)).toFixed(1)} ${(y + r * Math.sin(a)).toFixed(1)}`; }
function wedge(r1, r2, d1, d2, y) {
    return `M${at(r1, d1, y)}L${at(r2, d1, y)}A${r2} ${r2} 0 0 1 ${at(r2, d2, y)}L${at(r1, d2, y)}A${r1} ${r1} 0 0 0 ${at(r1, d1, y)}Z`;
}

const SIZES = { // by string count
    4: { gapX: 142, gapY: 74, top: 424, scale: 1, thick: 9 },
    5: { gapX: 116, gapY: 60, top: 408, scale: 0.82, thick: 9 },
    6: { gapX: 95, gapY: 50, top: 398, scale: 0.68, thick: 6.5 },
    7: { gapX: 79, gapY: 43, top: 392, scale: 0.57, thick: 6 },
    8: { gapX: 68, gapY: 38, top: 388, scale: 0.49, thick: 5.5 },
};
function layout(n) {
    const { gapX, gapY, top, scale, thick } = SIZES[n];
    return Array.from({ length: n }, (_, i) => {
        const px = 566 - i * gapX;
        return { px, py: 186 + (566 - px) * 0.3, y: top + i * gapY, scale, w: thick * (1 - i / (2 * n)) };
    });
}

function still(W, rows) {
    const bottom = rows[rows.length - 1].y + 46, top = rows[0].y - 46;
    const wood = `M-20 446L600 268Q668 250 706 300Q752 366 800 380Q880 ${top} ${NUT} ${top}V${bottom}Q880 ${bottom} 812 ${bottom + 34}Q700 ${bottom + 118} 560 ${bottom + 112}L-20 ${bottom + 128}Z`;
    return `<svg class="hs-still" aria-hidden="true" preserveAspectRatio="xMinYMid meet" viewBox="0 0 ${W} ${H}">
<defs>
<radialGradient id="hsRoom" cx=".34" cy=".3" r=".85"><stop offset="0" stop-color="#4a433c"/><stop offset=".45" stop-color="#292521"/><stop offset="1" stop-color="#0f0d0c"/></radialGradient>
<linearGradient id="hsWood" x1="0" y1="0" x2=".25" y2="1"><stop offset="0" stop-color="#a5673a"/><stop offset=".4" stop-color="#74431f"/><stop offset="1" stop-color="#2c170c"/></linearGradient>
<linearGradient id="hsBoard" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3b2a20"/><stop offset="1" stop-color="#17100c"/></linearGradient>
<linearGradient id="hsBar" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#6e675e"/><stop offset=".4" stop-color="#e6dfd3"/><stop offset="1" stop-color="#57514a"/></linearGradient>
<filter id="hsPlaster" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".018 .03" numOctaves="4" seed="4"/><feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1.5 -.62"/></filter>
<filter id="hsGrain" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".0025 .07" numOctaves="4" seed="11"/><feColorMatrix values="0 0 0 0 .1 0 0 0 0 .04 0 0 0 0 .01 0 0 0 2.2 -.85"/><feComposite in2="SourceGraphic" operator="in"/></filter>
<filter id="hsSoft"><feGaussianBlur stdDeviation="16"/></filter>
</defs>
<rect width="${W}" height="${H}" fill="url(#hsRoom)"/><rect width="${W}" height="${H}" filter="url(#hsPlaster)" opacity=".5"/>
<path d="${wood}" transform="translate(16 34)" fill="#000" opacity=".6" filter="url(#hsSoft)"/>
<rect x="${NUT}" y="${top}" width="${W - NUT}" height="${bottom - top}" fill="url(#hsBoard)"/>
<path d="${wood}" fill="url(#hsWood)"/><path d="${wood}" fill="#000" filter="url(#hsGrain)"/>
<path d="M-20 446L600 268Q668 250 706 300Q752 366 800 380Q880 ${top} ${NUT} ${top}" fill="none" stroke="#e0a570" stroke-opacity=".5" stroke-width="3"/>
${[1130, 1330, 1520, 1700, 1870, 2030, 2180].filter((x) => x < W).map((x) => `<rect x="${x}" y="${top}" width="7" height="${bottom - top}" fill="url(#hsBar)" opacity=".75"/>`).join('')}
<rect x="${NUT - 7}" y="${top - 4}" width="14" height="${bottom - top + 8}" rx="4" fill="#e9e1d0"/>
</svg>`;
}

/** opts: {strings:[{name,spoken,color}], title, note, tunings, picked, onPick, onPeg, buttons:[{label,run}]} */
export function createView(opts) {
    const n = opts.strings.length, rows = layout(n);
    const root = el('<dialog id="headstock-tuner" aria-modal="true" role="dialog" aria-label="Tuner" tabindex="-1"></dialog>');
    const bar = el(`<div class="hs-bar"><span class="hs-note">${esc(opts.note || '')}</span></div>`);
    if (opts.tunings) {
        const sel = el(`<select aria-label="Tuning">${opts.tunings.map((t, i) => `<option value="${i}"${i === opts.picked ? ' selected' : ''}>${esc(t.name)}</option>`).join('')}</select>`);
        sel.onchange = () => opts.onPick(Number(sel.value));
        bar.append(sel);
    }
    for (const b of opts.buttons) { const btn = el(`<button type="button">${esc(b.label)}</button>`); btn.onclick = b.run; bar.append(btn); }
    let live, W;
    // Clicks must not reach the page behind (the built-in tuner closes on outside clicks).
    root.addEventListener('click', (e) => {
        e.stopPropagation();
        const peg = e.target.closest?.('[data-peg]');
        if (peg) opts.onPeg(Number(peg.dataset.peg));
    });

    root.addEventListener('cancel', (e) => e.preventDefault()); // Esc is handled in main.js

    function build() {
        W = Math.max(1480, Math.round(H * window.innerWidth / Math.max(1, window.innerHeight)));
        root.replaceChildren(el(still(W, rows)), el(`<svg class="hs-live" preserveAspectRatio="xMinYMid meet" viewBox="0 0 ${W} ${H}">
<defs>
<linearGradient id="hsHead" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4b4845"/><stop offset=".5" stop-color="#1d1b1a"/><stop offset="1" stop-color="#0b0a0a"/></linearGradient>
<linearGradient id="hsShine" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".45"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/></linearGradient>
<radialGradient id="hsPost" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#e8e4dd"/><stop offset=".55" stop-color="#8d877e"/><stop offset="1" stop-color="#35312d"/></radialGradient>
<linearGradient id="hsGlass" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#16202d" stop-opacity=".95"/><stop offset="1" stop-color="#31445a" stop-opacity=".9"/></linearGradient>
<filter id="hsGlow" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="12"/></filter>
</defs>
<g data-g="strings"></g><g data-g="pegs"></g><g data-g="dial"></g>
<text data-g="say" x="${W - 60}" y="104" text-anchor="end" fill="#fff" font-size="58"></text>
<text data-g="sub" x="${W - 60}" y="148" text-anchor="end" fill="#d3cabd" font-size="25"></text></svg>`), bar);
        live = Object.fromEntries([...root.querySelectorAll('[data-g]')].map((g) => [g.dataset.g, g]));
        lastPegs = '';
    }

    let shown = 0, zoom = 1.6, lastPegs = '';
    function draw(st, say, sub) {
        const cur = opts.strings[st.idx], row = rows[st.idx], y = row.y, over = st.phase === 'done';
        const lit = st.inTune || over ? GREEN : cur.color;
        const sounding = st.cents !== null;

        const key = [st.idx, st.phase, lit, sounding, st.done].join();
        if (key !== lastPegs) {
            lastPegs = key;
            live.strings.innerHTML = rows.map((r, i) => {
                const on = i === st.idx && !over, c = on ? lit : st.done[i] || over ? GREEN : opts.strings[i].color;
                const d = `M${r.px + 34 * r.scale} ${r.py + 196 * r.scale}L${NUT} ${r.y}H${W}`;
                return `${on ? `<path d="${d}" fill="none" stroke="${c}" stroke-width="${sounding ? 30 : 18}" opacity="${sounding ? .32 : .18}" filter="url(#hsGlow)"/>` : ''}
<path d="${d}" fill="none" stroke="#000" stroke-opacity=".45" stroke-width="${r.w}" transform="translate(3 9)"/>
<path d="${d}" fill="none" stroke="${c}" stroke-width="${r.w}" opacity="${on ? 1 : .62}"/>
<path d="${d}" fill="none" stroke="#fff" stroke-width="${r.w}" stroke-dasharray="1.6 3.4" opacity="${on ? .4 : .2}"/>`;
            }).join('');
            live.pegs.innerHTML = rows.map((r, i) => {
                const on = i === st.idx && !over, ok = st.done[i] || over, c = on ? lit : ok ? '#2f7d42' : 'url(#hsHead)';
                const shape = 'M-62 -24Q-66 -50 -38 -48Q0 -38 38 -48Q66 -50 62 -24Q58 14 22 30L13 54H-13L-22 30Q-58 14 -62 -24Z';
                return `<g class="hs-peg" data-peg="${i}" transform="translate(${r.px} ${r.py}) scale(${r.scale})">
<title>${esc(opts.strings[i].spoken)} string</title>
<path d="M12 40L34 190" stroke="#000" stroke-opacity=".45" stroke-width="30" transform="translate(10 14)"/>
<path d="M10 40L34 190" stroke="#121110" stroke-width="27" stroke-linecap="round"/><path d="M5 44L27 176" stroke="#5a5550" stroke-width="5" stroke-linecap="round"/>
<ellipse cx="42" cy="206" rx="46" ry="40" fill="#000" opacity=".5"/><circle cx="34" cy="196" r="37" fill="url(#hsPost)"/><circle cx="34" cy="196" r="17" fill="#2a2725"/><circle cx="34" cy="196" r="17" fill="none" stroke="#c9c2b8" stroke-width="2.5"/>
<g transform="rotate(-12)">${on ? `<path d="${shape}" fill="${c}" opacity=".85" filter="url(#hsGlow)"/>` : ''}
<path class="hs-head" d="${shape}" fill="${c}" stroke="${on ? '#fff' : '#000'}" stroke-opacity="${on ? .9 : .7}" stroke-width="3"/><path d="${shape}" fill="url(#hsShine)" pointer-events="none"/>
<text y="-2" text-anchor="middle" dominant-baseline="central" font-size="${opts.strings[i].name.length > 1 ? 44 : 54}" fill="#fff" stroke="#000" stroke-opacity=".45" stroke-width="5" paint-order="stroke">${esc(opts.strings[i].name)}</text></g></g>`;
            }).join('');
        }

        if (sounding) {
            shown = Math.abs(st.cents - shown) > 80 ? st.cents : shown + (st.cents - shown) * 0.4;
            zoom += ((Math.abs(st.cents) < 8 ? 5 : 1.6) - zoom) * 0.22;
        } else { // string gone quiet: settle back to 0 so an old reading never looks live
            shown = Math.abs(shown) < 0.5 ? 0 : shown * 0.75;
            zoom += (1.6 - zoom) * 0.22;
        }
        live.dial.innerHTML = over ? '' : dial(st, y, lit, sounding, cur.name);
        live.say.textContent = say; live.say.setAttribute('fill', st.inTune || over ? GREEN : '#fff');
        live.sub.textContent = sub;
    }

    function dial(st, y, lit, sounding, name) {
        const span = 40, limit = st.phase === 'check' ? 3 : 2, clamp = (d) => Math.max(-span, Math.min(span, d));
        const g1 = clamp((-limit - shown) * zoom), g2 = clamp((limit - shown) * zoom);
        const step = zoom > 3.2 ? 1 : 2, big = zoom > 3.2 ? 5 : 10;
        const low = sounding && !st.inTune && st.cents < 0, high = sounding && !st.inTune && st.cents > 0;
        let s = `<path d="${wedge(204, 300, -span, span, y)}" fill="url(#hsGlass)" stroke="#6f8aa8" stroke-width="2"/>`;
        if (g2 > g1) s += `<path d="${wedge(206, 298, g1, g2, y)}" fill="${GREEN}" opacity="${sounding ? .55 : .25}"/>`;
        const from = Math.ceil((shown - VIEWS) / step) * step;
        for (let v = from; v <= shown + VIEWS; v += step) {
            const d = (v - shown) * zoom; if (Math.abs(d) > span - 1) continue;
            const main = v % big === 0;
            s += `<path d="M${at(298, d, y)}L${at(main ? 268 : 282, d, y)}" stroke="#dbe5f0" stroke-width="${main ? 3 : 1.6}"/>`;
            if (main) s += `<text transform="translate(${at(238, d, y)}) rotate(${d.toFixed(1)})" text-anchor="middle" dominant-baseline="central" fill="#eaf1f8" font-size="24">${v > 0 ? '+' + v : v}</text>`;
        }
        s += `<path d="${wedge(92, 196, -span, -15, y)}" fill="${low ? '#f4efe6' : '#4a4642'}" stroke="#000" stroke-opacity=".5"/><path d="${wedge(92, 196, 15, span, y)}" fill="${high ? '#f4efe6' : '#4a4642'}" stroke="#000" stroke-opacity=".5"/>`;
        s += `<path d="${wedge(86, 200, -14, 14, y)}" fill="${st.inTune ? '#256b38' : '#23405f'}" stroke="#a9bdd2" stroke-width="2"/>`;
        s += `<text x="${DIAL + 146}" y="${y}" text-anchor="middle" dominant-baseline="central" fill="#fff" font-size="34">${sounding ? signed(st.cents) : '–'}</text>`;
        s += `<path d="M${DIAL + 266} ${y}H${DIAL + 314}" stroke="#fff" stroke-width="3" opacity="${sounding ? 1 : .4}"/>`;
        const bx = DIAL + 388, round = 2 * Math.PI * 56;
        s += `<circle cx="${bx}" cy="${y}" r="56" fill="#131110" stroke="#4a4642" stroke-width="8"/><circle cx="${bx}" cy="${y}" r="56" fill="none" stroke="${lit}" stroke-width="8" stroke-dasharray="${((st.inTune ? st.hold : 1) * round).toFixed(1)} ${round.toFixed(1)}" transform="rotate(-90 ${bx} ${y})"/>`;
        s += `<text x="${bx}" y="${y}" text-anchor="middle" dominant-baseline="central" fill="${lit}" font-size="${name.length > 1 ? 46 : 58}">${esc(name)}</text>`;
        if (low) s += `<path d="M${bx} ${y - 104}l26 32h-52z" fill="#fff"/>`;
        if (high) s += `<path d="M${bx} ${y + 104}l26 -32h-52z" fill="#fff"/>`;
        return s;
    }

    build();
    window.addEventListener('resize', build);
    document.body.append(root);
    root.showModal(); // above everything, including other windows already open
    return { root, draw, destroy() { window.removeEventListener('resize', build); root.close(); root.remove(); } };
}
