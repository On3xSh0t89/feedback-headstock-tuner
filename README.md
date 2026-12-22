# Headstock Tuner

A full-screen tuner for [feedBack](https://github.com/got-feedback/feedBack).
It shows your headstock, lights up the string to play, and puts a curved dial on
that string with a reading in tenths of a cent.

![The tuner with the low E string 6.4 cents flat](docs/tuner.jpg)

Works with every instrument feedBack offers: **6-, 7- and 8-string guitar** and
**4-, 5- and 6-string bass**. The one exception is a 5-string bass strung with a
high C, which gets the standard tuner.

## Using it

**From the top bar.** Open the tuner, click the gear, and under
**Visualization** pick **Headstock (full screen)**. From then on the tuner
button opens this one. **Standard tuner**, at the bottom right, switches back.

**Before a song.** When a song needs a different tuning from the one you're in,
the tuner opens first and the song waits. **Skip** plays it anyway. You can turn
this off in **Settings**.

- Play each string from low to high. A string passes when it stays within
  2 cents for half a second. Click a peg to pick a string yourself.
- If any string started more than 5 cents out, you play them all once more,
  because tuning one string shifts the others a little.
- If you play the wrong string, it says which one you played.
- Outside a song, the menu at the bottom right lists feedBack's tunings for
  your instrument.
- When you finish, feedBack knows your new tuning.

It never asks you to tune a string more than 2 semitones above standard. Some
bass charts write low tunings an octave up; those are brought back down, and the
tuner doesn't open by itself for them.

## Install

In feedBack, open **Plugins → Plugin Manager → Install from git** and paste:

```
https://github.com/On3xSh0t89/feedback-headstock-tuner
```

Or clone it into your plugins folder and restart feedBack:

```bash
git clone https://github.com/On3xSh0t89/feedback-headstock-tuner
```

## Details

- In feedBack Desktop it reads the audio engine directly. In a browser it uses
  the standard tuner's readings.
- It works alongside FeedForge Connect: you tune first, then get the ranked
  question.
- It doesn't open by itself in multiplayer rooms or split screen, or when the
  standard tuner is already set to open on tuning changes.
- `DESIGN.md` explains how it's put together. Run the tests with
  `node --test tests/core.test.js`.

All the artwork here is original.

## License

MIT
