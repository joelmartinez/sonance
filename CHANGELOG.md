# Changelog

All notable changes to Sonance are recorded in this file. The format follows Keep a Changelog, and the project follows Semantic Versioning: the version in package.json is the single source of truth, every change that will ship is written into this file's Unreleased section in the same commit that makes it, a release renames that section to the new version with its date before publishing, and breaking changes to the public exports in src/index.js are called out in plain words (a major version bump once the package is past 1.0, and a minor bump with a clear breaking note while it is still 0.x). Nothing is published to npm except on the owner's explicit word in an interactive session.

## [Unreleased]

### Added

- Surface footsteps: `src/footsteps.js` exported from the package root — `FOOTSTEP_SURFACES` (`carpet`, `hardwood`, `tile`), `footstepPatch(surface, { seed, velocity, volume })` as plain Instrument data (a noise sole over a membrane weight; carpet dark and soft, hardwood a resonant knock, tile bright with a short room reflection; the seed varies each step deterministically and velocity scales level and brightness), `resolveFootstepSurface(fact)` reading the floor fact in the shapes Photonic's procedural materials produce (the name, a `{ floor }` record, or a mesh's `userData.photonicSurface`), and `footstepPatchForFact(fact, options)` as the one-call path from a floor mesh to a step, returning null for a non-floor fact so a wall makes no sound. The floor is one fact shared with the renderer, so what a floor looks like and what it sounds like cannot drift apart.
- Three synthesis families as first-class Instrument layer types, so a sound is designed by declaring its family and parameters instead of wiring synths by hand: `additive` (stacked partials, each with its own ratio, gain in dB, envelope, detune, and velocity curve — the upper partials can answer only hard hits, the shape of a struck string), `subtractive` (one oscillator per voice through a resonant filter with its own cutoff envelope, declared in the MonoSynth convention of a base frequency plus octaves of sweep), and `fm` (a Tone.FMSynth voice declared by harmonicity, modulation index, and carrier/modulator envelopes — the electric-piano, bell, and metallic-bass territory of the Yamaha FM chips). `Instrument.setOscillator` and `setEnvelope` now reach the new families alongside `synth`, and the library-usage docs describe the full layer vocabulary.
- A per-layer `velocityRange: [min, max]`: a layer only answers attacks whose velocity (after the layer's own velocity scaling) falls inside the window, which makes velocity-split designs — layered samples, a hammer layer that speaks only on hard hits — expressible in a single instrument. Releases are never gated, so a sounded note always releases.
- Pitch-scaled decay for `additive` partials: a partial (or its layer) may declare `decayPerOctave` and `decayReference`, and the envelope decay used for each attack is the declared decay multiplied by `decayPerOctave` raised to the octaves between the played note and the reference. Real strings ring far longer in the bass than in the treble, and a struck-string design (a piano above all) cannot be expressed with one fixed decay for every pitch; with the scaling declared, the decay is set on the partial's synth immediately before each attack, so voices already sounding keep the decay they were struck with.

### Fixed

- A transposed or fixed-note layer now releases the pitch it actually attacked. Releases previously carried the originally requested note, so a layer sounding an octave up (a piano's octave layer, say) was told to release a pitch it never played and could be left ringing.

### Added

- The documentation site (roadmap DOCS): a Chloroplast site under `docs/` in the Modulator docs' per-site pattern, with a GitHub Pages workflow, covering install, concepts, and library usage. Its pages run the real library live — the quickstart built and played in the page, note sequences timed by the library's own MIDI helpers, and a real `@codecube/modulator` system injected into a real engine — with the library delivered to the pages as bundled ES module files under `docs/source/assets/`.
- The modulation dependency is declared (roadmap M1): `@codecube/modulator` at ^0.1.0 is an optional peer dependency, so a consumer who wants modulation has a declared, versioned path — today, installing from a checkout of its GitHub repo as the README's Modulation section describes — and a consumer who does not is never forced to install it. Sonance itself still imports nothing for modulation; the system is injected through the engine options exactly as before, and a real `ModulationSystem` from that package satisfies the contract with no adapter.

## [0.1.0] — not yet published (prepared 2026-11-11)

The first package-ready build, prepared for the owner's publish gate. It has not been published to npm; until the owner says the word, consumers use the GitHub repo or a local checkout, as the README describes.

### Added

- The standalone library extracted from codecube.net's Static-Site-Generator (roadmap E1 and E2): the engine, Sound, Soundtrack, Channel, and Instrument classes, the effects chain builder, the MIDI and variation helpers, the soundtrack loader, the scene manager with four built-in presets, and one demo soundtrack, packaged as @codecube/sonance under the MIT license.
- Sonance's own examples (roadmap X1): a standalone audio demo and synth designer under examples/, rebuilt from the host's parked modules so they import the library as an ES module and run with no site files present.
- Package readiness (roadmap P1): a finished exports map, hand-written type declarations in src/index.d.ts that match the real public surface in src/index.js and were compiled against a test consumer, a README quickstart verified from the packed tarball in a clean folder, and this changelog.

### Changed

- Decoupling (roadmap D1 and D2): modulation is no longer imported from the host site. The engine takes an optional modulation system through its options, and works fully for Sounds and Soundtracks with none injected.

### Removed

- Breaking, while still 0.x: the nine host-era Modulation re-exports and the Modulation namespace are gone from the public surface, and the library entry no longer sets a window.Sonance global. Consumers import the ES module instead.
