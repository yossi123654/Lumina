import { type Inst, INSTRUMENTS } from "./instruments.ts";
import { type World, WORLDS } from "./worlds.ts";

/** What the player chose last. */
export interface Choice {
  world: World;
  inst: Inst;
  backing: boolean;
}

const CHOICE = "lumina-choice";
const LOOP = "lumina-loop";

/** Browsers may forbid storage, or have no room left: playing goes on without it. */
function read(name: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(name) ?? "null");
  } catch {
    return null;
  }
}
function write(name: string, data: unknown) {
  try {
    localStorage.setItem(name, JSON.stringify(data));
  } catch {
    // What was kept before stays.
  }
}

/** The last choice. What is missing or unknown by now is as on a first visit. */
export function keptChoice(): Choice {
  const kept = (read(CHOICE) ?? {}) as Record<string, unknown>;
  return {
    world: WORLDS.find((w) => w.id === kept.world) ?? WORLDS[0],
    inst: INSTRUMENTS.find((i) => i.id === kept.inst)?.id ?? "synth",
    backing: kept.backing !== false,
  };
}
export const keepChoice = ({ world, inst, backing }: Choice) => write(CHOICE, { world: world.id, inst, backing });

/** The last loop as it was written. Whoever loads it checks it. */
export const keptLoop = () => read(LOOP);
export const keepLoop = (data: unknown) => write(LOOP, data);

// ---- Sound files

const { userAgent = "", platform = "", maxTouchPoints = 0 } = globalThis.navigator ?? {};
/** An iPad says that it is a Mac, but no Mac has a touch screen. */
const APPLE = /iPhone|iPad/.test(userAgent) || (platform === "MacIntel" && maxTouchPoints > 1);
/** Whether a file can be saved without asking the player, who may have gone. */
export const savesAlone = !APPLE;

/** Lets the player save or send a file, or just saves it when nobody `asked` for that. Answers how it went. */
export async function handOver(file: File, asked: boolean): Promise<"shared" | "saved" | "offered" | "closed"> {
  // Elsewhere the question may have no way to just save it, and on a PC it closes the full screen.
  if (asked && APPLE && navigator.canShare?.({ files: [file] }))
    try {
      await navigator.share({ files: [file] });
      return "shared";
    } catch (e) {
      if ((e as Error).name === "AbortError") return "closed";
      // Not allowed at this moment: then as any other download.
    }
  download(file);
  // Safari asks first, and does not tell the answer.
  return APPLE ? "offered" : "saved";
}

function download(file: File) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  a.click();
  // A slow phone may still be reading it.
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}
