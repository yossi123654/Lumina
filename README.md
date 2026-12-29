# Lumina

A screen you play like an instrument. Every touch is a note and a burst of light, notes
always fit together, and what you play can repeat as a loop while you add to it. Made for a
big touch screen; phones and tablets play too.

**Play it now: [lumina-delta-lac-67.vercel.app](https://lumina-delta-lac-67.vercel.app)**

## Play

- **The small light** at the bottom is all that stays on the picture. Touch it for instruments,
  worlds and loops. The menu closes by itself, or when you play on.
- **Touch** plays a note. Right is higher, up is brighter, and on most instruments also louder.
  **Slide** to move through the notes.
- **Ten fingers** play ten notes, and several people can play at once.
- **Worlds**: Space, Ocean, Neon and Fire each have their own light, key, tempo and instruments.
- **Twelve instruments**: synth, piano, harp, guitar, violin, flute, choir, handpan, chords,
  bass, drums and hand drums. Each has its own light too, and the waves of a touch bend the
  picture like water. Sliding strikes every string of a harp or key of a piano, and bends a
  violin, flute or voice from note to note.
- **Record** keeps what you play and repeats it every four bars. Record again to add a layer.
  While it records the small light is red: touch it to stop. A ring around it then follows the
  loop. Undo takes back the last layer, or a clear.
- **The note button** turns the quiet background music off. It varies as it goes, with small
  fills, and by itself it already leaves out any chords, bass or drums that you have looped.
- **The cassette button** records all you hear to a sound file. Press it again to stop and save.
  Meanwhile a small white mark stays beside the small light. An iPhone or iPad asks where the
  file should go; other devices put it with your downloads. When you walk away or hide the page,
  the file is saved by itself; while a loop plays on, after ten minutes without a touch. An iPhone
  or iPad cannot do that: there it waits for you to press the button.
- **The hand button** lets you play in the air, with a camera. Raise a hand, close it to play,
  move it to slide, open it to stop. Two hands play at a time, or one on a small device. A
  hand that closes on the small light opens the menu, and on a button presses it. Only full
  screen needs a real touch: browsers insist.
- **Keyboard**: the row from A to ; plays one note after another, and the row from Q to P goes on
  from there, as far as there are notes: a small window has fewer, and so have chords, bass and
  drums. 1 to 0, - and = choose the instrument, Space records, Escape closes the menu.

It remembers the world, the instrument and whether the background music is on. Your last loop
is kept too: after a reload, Undo brings it back, until you record a new one.

Left alone for a minute and a half with no loop playing, it returns to its title.

## Run it yourself

Needs [Node](https://nodejs.org) 22.18 or newer.

    npm install
    npm run dev       # while changing it: http://localhost:5190
    npm run show      # the finished app, for this PC and others on the same Wi-Fi (port 5191)
    npm test          # notes, tempo, loops, tuning, following hands, what is remembered, and offline use

`npm run show` prints the address to open on a phone, tablet or big screen. Windows may ask
once to let Node through the firewall: allow private networks only.

Browsers allow the camera, installing the app, using it offline, keeping the screen awake and,
on an iPhone or iPad, the question where a sound file should go only on `localhost` or an `https`
address, such as the one at the top. Over plain Wi-Fi everything else works. After one visit with the
internet it opens without; only the files for the camera have to be used once.

## Online

The address at the top is served by [Vercel](https://vercel.com), from this repository. A push to `main`
is built and goes live by itself. A push to another branch gets an address of its own to try it
on, which asks for a Vercel login. Vercel finds the settings by itself: `npm run build` makes the
app, and `dist` holds it. There is no server behind it, and nothing secret to set up.

What is remembered, and an installed app, belong to one address: at another they start afresh.

## On a big screen

- Press the full-screen button. A touch screen connected to a PC must reach it by USB as
  well as HDMI, or touches do not arrive.
- Sound over Bluetooth comes late, often by a fifth of a second. Use a cable or the screen's
  own speakers.
- If chords of three or more fingers stop, or the window jumps away, the system takes them for
  its own gestures. On Windows 11 turn off "Three- and four-finger touch gestures" under
  Settings, Bluetooth & devices, Touch. On an iPad turn off the gestures for four and five
  fingers under Settings, Multitasking & Gestures.
- The light starts at a middle quality, goes up when the graphics chip has room to spare and
  down when it cannot keep up. To fix it, add `?light=low`, `mid` or `high` to the address.

## In the air

- Stand or sit about 1 to 3.5 metres from the camera, with light on you and not behind you.
  Where you raise your first hand becomes the middle of the screen, or a bit beside it.
- The first start takes some seconds, while 22 MB load. After that they are kept.
- Following hands takes much of what a small computer has, so the light is simpler while the
  camera is on, and gets better again where there is room to spare. A note comes one to
  three tenths of a second after the hand closes: the busier the computer, the later.
- A green dot shows while the camera is on. While the page is hidden the camera is off.
- If the camera goes away, as with a loose plug or after sleep, it comes back by itself within
  half a minute, or the mode ends. The hand button ends it at any time.
- The camera's pictures stay on the device: a thread of the page looks at each and throws it
  away. The hand tracker would report how it is used to Google once a minute. Lumina blocks
  that: see `src/air/look.worker.ts`.

## How it is made

Plain TypeScript, WebGL 2 and Web Audio. Beside the font there is one library, for finding
hands. It loads only when the camera is first used.

| Where | What |
| --- | --- |
| `src/instruments.ts` | The twelve instruments: range, loudness and light of each |
| `src/worlds.ts` | The four worlds, all in one place: colours, movement, key, tempo, instruments. Start here to change one or add another |
| `src/music/` | Which note is where, the beat, and the loops. Has the tests |
| `src/audio/` | The engine that plays on time, the synths and drums, and `samples.ts`, which computes the piano, strings, flute, choir and handpan from how the real ones vibrate |
| `src/light/` | A fluid simulation, tens of thousands of dust particles, waves, strings and glow |
| `src/air/` | Playing in the air: the camera, a tracker for each hand, and following them in between. Has tests with made-up hands. `hand_landmarker.task` is the tracker's model |
| `src/main.ts`, `src/ui.ts` | Fingers, keys, buttons, and hands in the air |
| `src/keep.ts` | What outlives the page: the last choices, the last loop, and sound files |
| `public/sw.js` | Opens the app without the internet |

Sound is planned about 0.13 s ahead on the audio clock, so a busy picture cannot make the
music stumble; a live touch skips that and plays at once. The light is drawn on a thread of
its own, so that it never keeps a finger waiting, and the acoustic instruments are computed
on another during the first seconds. Until one is ready, the world's synth plays for it.

The hand tracker needs longer than a camera's picture lasts. So it looks only when fingers
move, or a few times a second, and in between each hand is followed by how its pixels move.

The font is [Jost](https://github.com/indestructible-type/Jost), under the SIL Open Font License.
Hands are found by [MediaPipe](https://github.com/google-ai-edge/mediapipe) and its hand
model, by Google, under the Apache License 2.0.
`npm run icons` draws the app's icons again.
