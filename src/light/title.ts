/** Where the title has ink, for the dust to settle on. */
export interface Letters {
  w: number;
  h: number;
  ink: Uint32Array;
}

/** Sets the word "Lumina" for a screen of this shape. */
export function letters(width: number, height: number): Letters {
  const c = document.createElement("canvas");
  const h = 420;
  c.width = Math.round((h * width) / height);
  c.height = h;
  const x = c.getContext("2d", { willReadFrequently: true })!;
  const word = [..."Lumina"];
  // Set wide, letter by letter: not every browser can space them itself.
  const set = (px: number) => {
    x.font = `400 ${px}px "Jost Variable", system-ui, sans-serif`;
    const wide = word.map((l) => x.measureText(l).width + px * 0.075);
    return { wide, whole: wide.reduce((a, b) => a + b) - px * 0.075 };
  };
  const want = c.width * (width > height ? 0.5 : 0.8);
  const { wide, whole } = set(Math.min((100 * want) / set(100).whole, h * 0.46));
  x.textBaseline = "middle";
  let at = (c.width - whole) / 2;
  word.forEach((l, i) => {
    x.fillText(l, at, h * 0.44);
    at += wide[i];
  });
  const { data } = x.getImageData(0, 0, c.width, c.height);
  const ink: number[] = [];
  for (let i = 0; i < c.width * c.height; i++) if (data[i * 4 + 3] > 120) ink.push(i);
  return { w: c.width, h, ink: new Uint32Array(ink) };
}
