import { detectPitch } from './pitch.js';
self.onmessage = (e) => self.postMessage(detectPitch(e.data.samples, e.data.sampleRate, e.data.range));
