/** Plays the scores through a sampled orchestra. node play.cjs <node_modules dir> <score dir> : writes <name>.<stem>.f32 (stereo pairs) */
const fs = require("fs"), path = require("path");
const [, , mods, dir] = process.argv;
console.error = () => {};
const ext = path.join(mods, "js-synthesizer/externals");
const L = require(path.join(ext, fs.readdirSync(ext).filter((f) => /with-libsndfile\.js$/.test(f)).pop()));
const J = require(path.join(mods, "js-synthesizer"));
(async () => {
  J.Synthesizer.initializeWithFluidSynthModule(L); await J.waitForReady();
  const s = new J.Synthesizer(); s.init(44100, { reverbActive: false, chorusActive: false, gain: 0.5, polyphony: 256 });
  const id = await s.loadSFont(fs.readFileSync(path.join(mods, "@librescore/sf3/MuseScore_General_Lite.sf3.wasm")));
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".json"))) {
    const score = JSON.parse(fs.readFileSync(`${dir}/${f}`)), name = f.slice(0, -5), N = Math.ceil((score.length + 3) * 44100);
    for (const [stem, notes] of Object.entries(score.stems)) {
      for (let c = 0; c < 16; c++) { s.midiAllSoundsOff(c); s.midiControl(c, 121, 0); s.midiControl(c, 7, 100); s.midiControl(c, 10, 64); }
      for (const [k, [p, pan]] of Object.entries(score.prog)) { const [st, c] = k.split(":"); if (st !== stem) continue; s.midiProgramSelect(+c, id, 0, p); s.midiControl(+c, 10, Math.round(64 + pan * 60)); }
      if (stem === "drums") s.midiProgramSelect(9, id, 128, score.kit);
      const ev = []; for (const [t, l, c, n, v] of notes) ev.push([Math.round(t * 44100), 1, c, n, v], [Math.round((t + l) * 44100), 0, c, n, 0]);
      ev.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      const l = new Float32Array(N), r = new Float32Array(N); let at = 0, i = 0;
      while (at < N) { while (i < ev.length && ev[i][0] <= at) { const e = ev[i++]; e[1] ? s.midiNoteOn(e[2], e[3], e[4]) : s.midiNoteOff(e[2], e[3]); } const to = Math.min(N, i < ev.length ? Math.max(at + 64, ev[i][0]) : N, at + 8192); const a = new Float32Array(to - at), b = new Float32Array(to - at); s.render([a, b]); l.set(a, at); r.set(b, at); at = to; }
      const o = new Float32Array(N * 2); o.set(l); o.set(r, N); fs.writeFileSync(`${dir}/${name}.${stem}.f32`, Buffer.from(o.buffer));
    }
    process.stdout.write(name + " ");
  }
  process.exit(0);
})();
