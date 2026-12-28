import { build, inOrder, type Job, jobs, type SampleName, type Take } from "./samples.ts";

export interface Built extends Take, Job {}

let left = jobs();

// Someone chose an instrument that is still waiting: it goes first.
self.onmessage = (e: MessageEvent<SampleName>) => {
  left = inOrder(left, e.data);
};

function next() {
  const job = left.shift();
  if (!job) return;
  const take: Built = { ...job, ...build(job.name, job.midi) };
  self.postMessage(take, { transfer: take.channels.map((c) => c.buffer) });
  // A rest between notes leaves the computer room for whoever is already playing.
  setTimeout(next, 30);
}
next();
