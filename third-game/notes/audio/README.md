# Sound

Everything in `assets/audio` is made by the scripts in this folder: oscillators, noise, filters and plucked or struck strings, written out sample by sample. Nothing is recorded or downloaded.

| Script | Makes |
|---|---|
| `sfx.mjs "^name$"` | every effect, a few variants each |
| `voice.mjs "regex"` | her voice: a throat, a mouth and a mask, sung through formants. The lines are the ones in the game |
| `music.mjs name ...` | the score in stems, played by `orchestra.mjs`. `phase1` and `phase2` make `base`, `mel` and `pow`; the extra layers are pieces of their own: `phase1_rot`, `phase2_rot`, `phase1_hero`, `phase2_hero`, `phase2_storm` |
| `pack.mjs near\|wide\|air\|voice` | puts the effects into a few files and writes `bank.json` |
| `listen.mjs` | records the running game to a wav plus a list of what happened when, and how loud each bus was |

Render first, then pack. The scripts need `ffmpeg` and write their raw files to `$TMPDIR`.
Do not run `music.mjs` and `pack.mjs` at the same time: both write `bank.json`.
Order for something new: render, pack, and only then name it in `sounds.js` and `events.js`. A sound that is not in the bank stays silent, it breaks nothing.
New lines go to the end of `SAY` in `voice.mjs`, new effects to the end of `sfx.mjs`: the seed of each one is its place in the list.

Check a file of the game with `node --input-type=module --check < file.js`. Plain `node --check file.js` does not see mistakes in modules.

## In the game (`src/audio`)

- `audio.js`: loading, playing, the mixing desk. Effects run at 0.8 against score and voice; a soft ceiling follows the limiter.
- `sounds.js`: how loud, how often and how far each effect is heard.
- `events.js`: which event of the game makes which sound.
- `score.js`: the score. It follows the fight, puts her blows on the beat and goes sour with the rot.

What the layers of the score answer to:

| Layer | Comes in |
|---|---|
| `base`, `mel` | always; the tune steps back as the rot takes over |
| `pow` | with every blow given or parried |
| `rot` | with the rot: a music box with missing teeth, flies, a cello that sags |
| `hero` | when he fights well without losing a tooth. The first one he loses ends it |
| `storm` | with her last storm in the second half, and for the last 12 % of her health |

Her voice goes bad with her (`audio.hoarse`), and from a quarter rotten on you hear her breathe.

Measured in a fight: -14 LUFS in the first half, -13 in the second, -12 in her last storm, no clipped samples, her lines about 7 dB above the music.
