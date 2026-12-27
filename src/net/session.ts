// A session carries messages between the two captains in a single agreed order.
import { driveBot } from '../game/bot';
import { Client, Cmd, Mode, Msg, Snapshot } from '../game/engine';
import { Rnd } from '../game/rules';

export interface Session {
  me: 0 | 1;
  seed: number;
  mode: Mode;
  /** Room code for network games; undefined against the computer. */
  code?: string;
  /** Online: a quick match between captains who do not know each other. */
  stranger?: boolean;
  send(m: Msg): void;
  /** Start delivering messages (including any history) to `cb`. */
  listen(cb: (m: Msg) => void, onPresence?: (online: boolean) => void): void;
  /** This captain is done with the room (left the battle report): once both are, the room may go. */
  finished?(): void;
  /** Online only: ask for, follow and open a rematch in a new room. */
  askRematch?(): Promise<void>;
  watchRematch?(cb: (r: { mine: boolean; theirs: boolean; next: string | null }) => void): () => void;
  openRematch?(): Promise<Session>;
  /** Online only: resolves once the second captain has sat down. */
  guest?(): Promise<void>;
  /** Online only: false while the second captain has not sat down yet; give up a room no one has joined. */
  seated?: boolean;
  abandon?(): Promise<void>;
  /** Online only: the server's clock, the same for both captains (ms). */
  now?(): number;
  close(): void;
}

/** In-memory ordered log. Each `send` reaches every listener in the same order. */
export class Bus {
  private queue: Msg[] = [];
  private draining = false;
  private subs: ((m: Msg) => void)[] = [];
  log: Msg[] = [];
  subscribe(cb: (m: Msg) => void) { this.subs.push(cb); }
  send = (m: Msg) => {
    this.queue.push(JSON.parse(JSON.stringify(m)));
    if (this.draining) return;
    this.draining = true;
    while (this.queue.length) { const q = this.queue.shift()!; this.log.push(q); for (const s of this.subs) s(JSON.parse(JSON.stringify(q))); }
    this.draining = false;
  };
}

/** A battle against the machine as the browser keeps it, to take up again if the phone closed the page. */
export interface SavedBattle { v: string; t: number; name: string; seed: number; mode: Mode; log: Msg[]; me: Snapshot; bot: Snapshot }

/** Play against the computer: the bot is simply the other client on a local bus. */
export class LocalSession implements Session {
  me = 0 as const;
  seed: number;
  bus = new Bus();
  bot: Client;
  private closed = false;
  private started = false;
  /** With `wait`, the machine holds off until begin() names its commander (chosen once the player has chosen). */
  constructor(public mode: Mode = 'classic', private botDelay: number | null = 700, private rnd: Rnd = Math.random, wait = false, readonly saved?: SavedBattle) {
    this.seed = saved?.seed ?? Math.floor(Math.random() * 2 ** 31);
    this.bot = new Client(1, this.seed, (m) => !this.closed && this.bus.send(m), rnd, 'The machine', mode);
    if (saved) {
      this.bot.restore(saved.bot);
      this.bus.log = saved.log;
      for (const m of saved.log) this.bot.receive(JSON.parse(JSON.stringify(m)));
    }
    this.bus.subscribe((m) => !this.closed && this.bot.receive(m));
    if (!wait) this.begin();
  }
  /** Set the machine to work, leading `cmd` (or no commander). */
  begin(cmd?: Cmd) {
    if (this.started) return;
    this.started = true;
    if (!this.saved) this.bot.cmd = cmd;
    driveBot(this.bot, this.botDelay, this.rnd);
  }
  send(m: Msg) { if (!this.closed) this.bus.send(m); }
  /** The battle so far, both sides of it: between two messages, when nothing is on its way. */
  keep(me: Client, v: string): SavedBattle { return { v, t: Date.now(), name: me.name, seed: this.seed, mode: this.mode, log: this.bus.log, me: me.snapshot(), bot: this.bot.snapshot() }; }
  listen(cb: (m: Msg) => void) { for (const m of this.saved?.log ?? []) cb(JSON.parse(JSON.stringify(m))); this.bus.subscribe((m) => !this.closed && cb(m)); }
  close() { this.closed = true; }
}
