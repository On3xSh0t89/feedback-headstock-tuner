# Headstock Tuner: how it works

**Why:** tune on a picture of the headstock, one string at a time, with a precise readout.

**Approaches considered:** a full-screen plugin of its own (picked: room for the headstock, survives game updates), or a new face inside the standard tuner's small popup (cramped, and the game's list of faces is fixed).

## Rules
- Opens before a song only when its tuning differs from what the instrument is in (`feedBack.workingTuning`), and holds the song until finished or skipped.
- One string at a time, low to high. Within 2 cents for 0.5 s passes.
- If any string started more than 5 cents out, every string is played once more (3 cents allowed).
- The scale zooms in under 8 cents.
- Names the wrong string instead of giving a false direction, and ignores the last string while it rings on.
- String colours come from the note highway.
- **Safety:** never asks for more than 2 semitones above standard. Higher values in a chart are low tunings written an octave up, so they drop an octave, and those songs never open the tuner by themselves.
- 6-, 7- and 8-string guitar and 4-, 5- and 6-string bass, as in the game's own list. A 5-string bass with a high C gets the standard tuner: to the game that is "+5" on every string, which looks the same as dangerous over-tightening.
- A song with fewer strings than the instrument tunes only the strings they share, found by pitch: a 4-string part is the top four of a 5-string bass but the middle four of a 6-string.

## The top bar option
The standard tuner builds its gear menu each time it opens and only knows its own faces. The plugin adds "Headstock (full screen)" to that list and handles the choice before the standard tuner sees it. The choice is kept in the plugin's own `localStorage` key, so removing the plugin leaves the standard tuner on the face it had.

## Parts
| File | Job |
|---|---|
| `src/core.js` | tunings, which string is sounding, pass rules (pure, tested) |
| `src/pitch.js`, `src/pitch-worker.js` | pitch detection (pure, tested) and its worker |
| `src/listen.js` | live audio from the game's engine; falls back to the standard tuner's readings |
| `src/view.js` | the picture |
| `src/main.js` | when to open, holding the song, the top bar option, settings |

## Things learned while building
- FeedForge Connect opens a "ranked?" window on every song and starts the song itself. The tuner therefore opens as a top-level `<dialog>` above it and shares the autoplay hold (`main.js`, "Holding the song"), because the game's newest hold cancels older ones.
- Never opens by itself in a multiplayer room or split screen, or when the standard tuner's own auto-open is on.
