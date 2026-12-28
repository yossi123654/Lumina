# Lumina

A screen you play like an instrument. Every touch is a note and a burst of light, notes
always fit together, and what you play can repeat as a loop while you add to it. Made for a
big touch screen; phones and tablets play too.

## Play

- **The small light** at the bottom is all that stays on the picture. Touch it for instruments,
  worlds and loops. The menu closes by itself, or when you play on.
- **Touch** plays a note. Right is higher, up is brighter. **Slide** to move through the notes.
- **Ten fingers** play ten notes, and several people can play at once.
- **Worlds**: Space, Ocean, Neon and Fire each have their own light, key, tempo and instruments.
- **Twelve instruments**: synth, piano, harp, guitar, violin, flute, choir, handpan, chords,
  bass, drums and hand drums. Each has its own light too. Sliding strikes every string of a
  harp or key of a piano, and bends a violin, flute or voice from note to note.
- **Record** keeps what you play and repeats it every four bars. Record again to add a layer.
  While it records the small light is red: touch it to stop. A ring around it then follows the
  loop. Undo takes back the last layer, or a clear.
- **The note button** turns the quiet background music off. By itself it already leaves out
  any chords, bass or drums that you have looped.
- **Keyboard**: A to L (and ;) play, 1 to 0, - and = choose the instrument, Space records.

Left alone for a minute and a half with no loop playing, it returns to its title.

## Run it

Needs [Node](https://nodejs.org) 22.18 or newer.

    npm install
    npm run dev       # while changing it: http://localhost:5190
    npm run show      # the finished app, for this PC and others on the same Wi-Fi (port 5191)
    npm test          # the notes, chords, tempo and loops, and the tuning of every instrument

`npm run show` prints the address to open on a phone, tablet or big screen. Windows may ask
once to let Node through the firewall: allow private networks only.

Browsers allow installing the app, using it offline and keeping the screen awake only on
`localhost` or an `https` address. Over plain Wi-Fi everything else works.

## On a big screen

- Press the full-screen button. A touch screen connected to a PC must reach it by USB as
  well as HDMI, or touches do not arrive.
- Sound over Bluetooth comes late, often by a fifth of a second. Use a cable or the screen's
  own speakers.
- The light starts at a middle quality, goes up when the graphics chip has room to spare and
  down when it cannot keep up. To fix it, add `?light=low`, `mid` or `high` to the address.

## How it is made

Plain TypeScript, WebGL 2 and Web Audio. No libraries at run time but the font.

| Where | What |
| --- | --- |
| `src/instruments.ts` | The twelve instruments: range, loudness and light of each |
| `src/worlds.ts` | The four worlds, all in one place: colours, movement, key, tempo, instruments. Start here to change one or add another |
| `src/music/` | Which note is where, the beat, and the loops. Has the tests |
| `src/audio/` | The engine that plays on time, the synths and drums, and `samples.ts`, which computes the piano, strings, flute, choir and handpan from how the real ones vibrate |
| `src/light/` | A fluid simulation, tens of thousands of dust particles, waves, strings and glow |
| `src/main.ts`, `src/ui.ts` | Fingers, keys, buttons |

Sound is planned about 0.13 s ahead on the audio clock, so a busy picture cannot make the
music stumble; a live touch skips that and plays at once. The light is drawn on a thread of
its own, so that it never keeps a finger waiting, and the acoustic instruments are computed
on another during the first seconds. Until one is ready, the world's synth plays for it.

The font is [Jost](https://github.com/indestructible-type/Jost), under the SIL Open Font License.
`npm run icons` draws the app's icons again.
