/**
 * A first-come-first-served line for searches. Frontier only tolerates one search every few seconds from this
 * connection, so when several people use the app (e.g. friends via a shared link) their searches take turns
 * instead of all hammering Frontier at once.
 */
export class SearchQueue {
  private active = 0;
  private waiting: Array<{ client: string; grant: () => void; notify: (ahead: number) => void }> = [];

  constructor(
    private readonly slots: number,
    private readonly maxWaiting: number,
    private readonly maxPerClient: number,
  ) {}

  /** How many searches are running plus waiting for this client. */
  private countFor(client: string) {
    return this.waiting.filter((w) => w.client === client).length + (this.activeClients.get(client) ?? 0);
  }
  private activeClients = new Map<string, number>();

  /**
   * Wait for a turn. Resolves with a release function once it's this search's turn. Rejects with a
   * user-facing message if the app is too busy or this person already has searches in progress.
   * `onAhead(n)` is called with how many searches are in front whenever that changes.
   */
  acquire(client: string, signal: AbortSignal, onAhead: (ahead: number) => void): Promise<() => void> {
    if (this.countFor(client) >= this.maxPerClient) {
      return Promise.reject(new Error("You already have searches running. Wait for them to finish, or press Stop."));
    }
    if (this.active >= this.slots && this.waiting.length >= this.maxWaiting) {
      return Promise.reject(new Error("GoWilder is busy right now. Try again in a few minutes."));
    }
    return new Promise((resolve, reject) => {
      const start = () => {
        this.active++;
        this.activeClients.set(client, (this.activeClients.get(client) ?? 0) + 1);
        let released = false;
        resolve(() => {
          if (released) return;
          released = true;
          this.active--;
          const n = (this.activeClients.get(client) ?? 1) - 1;
          if (n > 0) this.activeClients.set(client, n);
          else this.activeClients.delete(client);
          this.next();
        });
      };
      if (this.active < this.slots && !this.waiting.length) return start();
      const entry = { client, grant: start, notify: onAhead };
      this.waiting.push(entry);
      this.broadcast();
      signal.addEventListener(
        "abort",
        () => {
          const i = this.waiting.indexOf(entry);
          if (i >= 0) {
            this.waiting.splice(i, 1);
            this.broadcast();
            reject(new Error("Search was stopped."));
          }
        },
        { once: true },
      );
    });
  }

  private next() {
    while (this.active < this.slots && this.waiting.length) this.waiting.shift()!.grant();
    this.broadcast();
  }

  private broadcast() {
    this.waiting.forEach((w, i) => w.notify(this.active + i));
  }
}
