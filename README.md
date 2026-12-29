<p align="center">
  <a href="https://lumina-wawe.vercel.app">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/lumina.webp">
      <img src="docs/images/lumina-moving.webp" alt="Lumina. The title bursts into light under a few fingers, and comes back." width="100%">
    </picture>
  </a>
</p>

<h3 align="center">A screen you play like an instrument.</h3>

<p align="center">
  Every touch is a note and a burst of light.<br>
  The notes always fit together, and a loop<br>
  keeps what you play while you add to it.
</p>

<p align="center">
  <a href="https://lumina-wawe.vercel.app"><img src="docs/images/play.webp" alt="Play Lumina" width="236"></a>
</p>

<p align="center">
  <sub>Opens in your browser. No account, nothing to install.<br>Made for a big touch screen; phones and tablets play too.</sub>
</p>

<br>
<br>

<h3 align="center"><img src="docs/images/title-worlds.webp" alt="Four worlds" width="203"></h3>

<p align="center">Each has its own light, key, tempo and instruments.</p>

<p align="center">
  <img src="docs/images/space.webp" alt="Space, in A minor at 84 beats a minute: violet and amber light among stardust, with glowing harp strings" width="49%">
  <img src="docs/images/ocean.webp" alt="Ocean, in D major at 76 beats a minute: five turquoise and green swirls under fine rings on the water" width="49%">
  <img src="docs/images/neon.webp" alt="Neon, in E minor at 112 beats a minute: blue, violet and pink light crossing in front of glowing bars" width="49%">
  <img src="docs/images/fire.webp" alt="Fire, in D Freygish at 96 beats a minute: red and golden flames rising along guitar strings" width="49%">
</p>

<br>
<br>

<h3 align="center"><img src="docs/images/title-instruments.webp" alt="Twelve instruments, one small light" width="584"></h3>

<p align="center">
  A small light at the bottom is all that stays on the picture.<br>
  Touch it for instruments, worlds and loops. Play on, and the menu is gone.
</p>

<p align="center">
  <img src="docs/images/menu.webp" alt="The open menu: twelve instruments, four worlds, and the buttons for loops, sound and camera" width="100%">
</p>

<p align="center">
  Slide along a harp and every string is struck. Slide on a violin and the note bends.<br>
  Ten fingers play ten notes, and several people can play at once.
</p>

<br>
<br>

<h3 align="center"><img src="docs/images/title-air.webp" alt="Without touching" width="294"></h3>

<p align="center">
  With a camera, you play in the air.<br>
  Raise a hand, close it to play, move it to slide, open it to stop.
</p>

<p align="center">
  <img src="docs/images/air.webp" alt="Two hands drawn in light, each in a ring of dust: one is open, the other is closed and plays, with a trail of light behind it" width="100%">
</p>

<p align="center">The camera's pictures stay on your device.</p>

<br>
<br>

<h3 align="center"><img src="docs/images/title-details.webp" alt="The details" width="185"></h3>

<details>
<summary><b>How to play</b></summary>

<br>

- **Touch** plays a note. Right is higher, up is brighter, and on most instruments also louder.
  **Slide** to move through the notes.
- **The small light** opens the menu. It closes by itself, or when you play on.
- **Four worlds**: Space in A minor at 84 beats a minute, Ocean in D major at 76, Neon in E minor
  at 112 and Fire in D Freygish at 96.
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
- **The hand button** lets you play in the air. Two hands play at a time, or one on a small
  device. A hand that closes on the small light opens the menu, and on a button presses it. Only
  full screen needs a real touch: browsers insist.
- **Keyboard**: the row from A to ; plays one note after another, and the row from Q to P goes on
  from there, as far as there are notes: a small window has fewer, and so have chords, bass and
  drums. 1 to 0, - and = choose the instrument, Space records, Escape closes the menu.

It remembers the world, the instrument and whether the background music is on. Your last loop
is kept too: after a reload, Undo brings it back, until you record a new one.

Left alone for a minute and a half with no loop playing, it returns to its title.

</details>

<details>
<summary><b>In the air</b></summary>

<br>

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

</details>

<details>
<summary><b>On a big screen</b></summary>

<br>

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

</details>

<details>
<summary><b>Run it yourself</b></summary>

<br>

Needs [Node](https://nodejs.org) 22.18 or newer.

    npm install
    npm run dev       # while changing it: http://localhost:5190
    npm run show      # the finished app, for this PC and others on the same Wi-Fi (port 5191)
    npm test          # notes, tempo, loops, tuning, following hands, what is remembered, and offline use

`npm run show` prints the address to open on a phone, tablet or big screen. Windows may ask
once to let Node through the firewall: allow private networks only.

Browsers allow the camera, installing the app, using it offline, keeping the screen awake and,
on an iPhone or iPad, the question where a sound file should go only on `localhost` or an `https`
address, such as [the one online](https://lumina-wawe.vercel.app). Over plain Wi-Fi
everything else works. After one visit with the internet it opens without; only the files for the
camera have to be used once.

</details>

<details>
<summary><b>Online</b></summary>

<br>

[lumina-wawe.vercel.app](https://lumina-wawe.vercel.app) is served by
[Vercel](https://vercel.com), from this repository. A push to `main` is built and goes live by
itself. A push to another branch gets an address of its own to try it on, which asks for a Vercel
login. Vercel finds the settings by itself: `npm run build` makes the app, and `dist` holds it.
There is no server behind it, and nothing secret to set up.

What is remembered, and an installed app, belong to one address: at another they start afresh.

</details>

<details>
<summary><b>How it is made</b></summary>

<br>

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
| `docs/images/` | The pictures on this page: the app itself, played with `?light=high`. The hands in the air are made-up ones, as in the tests |

Sound is planned about 0.13 s ahead on the audio clock, so a busy picture cannot make the
music stumble; a live touch skips that and plays at once. The light is drawn on a thread of
its own, so that it never keeps a finger waiting, and the acoustic instruments are computed
on another during the first seconds. Until one is ready, the world's synth plays for it.

The hand tracker needs longer than a camera's picture lasts. So it looks only when fingers
move, or a few times a second, and in between each hand is followed by how its pixels move.

`npm run icons` draws the app's icons again.

</details>

<br>

<p align="center">
  Lumina is free. If it brings some light to your evening, you can buy me a beer.
</p>

<p align="center">
  <a href="https://buymeacoffee.com/yossipardo"><img src="docs/images/beer.webp" alt="Buy me a beer" width="236"></a>
</p>

<br>

<p align="center">
  <sub>
    Free to use, change and share, under the <a href="LICENSE">MIT License</a>. The font and the hand tracker keep their own.<br>
    Set in <a href="https://github.com/indestructible-type/Jost">Jost</a>, under the SIL Open Font License.<br>
    Hands are found by <a href="https://github.com/google-ai-edge/mediapipe">MediaPipe</a> and its hand model, by Google, under the Apache License 2.0.
  </sub>
</p>
