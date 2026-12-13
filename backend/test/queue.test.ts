import { describe, expect, it } from "vitest";
import { SearchQueue } from "../src/queue.js";

const never = new AbortController().signal;

describe("SearchQueue", () => {
  it("runs searches one at a time, in order, and reports who's ahead", async () => {
    const q = new SearchQueue(1, 5, 2);
    const aheadB: number[] = [];
    const relA = await q.acquire("a", never, () => undefined);
    let bStarted = false;
    const pB = q.acquire("b", never, (n) => aheadB.push(n)).then((r) => ((bStarted = true), r));
    await Promise.resolve();
    expect(bStarted).toBe(false);
    expect(aheadB).toEqual([1]);
    relA();
    const relB = await pB;
    expect(bStarted).toBe(true);
    relB();
  });

  it("limits searches per person and the length of the line", async () => {
    const q = new SearchQueue(1, 2, 2);
    await q.acquire("a", never, () => undefined);
    void q.acquire("a", never, () => undefined);
    await expect(q.acquire("a", never, () => undefined)).rejects.toThrow(/already have/);
    void q.acquire("b", never, () => undefined);
    await expect(q.acquire("c", never, () => undefined)).rejects.toThrow(/busy/);
  });

  it("drops a waiting search that is stopped", async () => {
    const q = new SearchQueue(1, 5, 2);
    const rel = await q.acquire("a", never, () => undefined);
    const ctl = new AbortController();
    const waiting = q.acquire("b", ctl.signal, () => undefined);
    ctl.abort();
    await expect(waiting).rejects.toThrow(/stopped/);
    rel();
    const next = await q.acquire("c", never, () => undefined);
    next();
  });
});
