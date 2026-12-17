const historyLimit = 32;
const maxSequence = 0xffff_ffff;

export type Actor = "alice" | "bob" | "outsider";
type Position = Readonly<{ x: number; y: number }>;
export type Move = Readonly<{
  commandId: number;
  expectedSeq: number;
  position: Position;
}>;
type Event = Readonly<{ seq: number; command: Move }>;
type Fault =
  | "forbidden"
  | "invalid"
  | "command_conflict"
  | "stale_sequence"
  | "sequence_exhausted";
export type MoveResult =
  | { kind: "applied" | "duplicate"; event: Event }
  | { kind: "error"; code: Fault };
export type Recovery =
  | { kind: "snapshot"; seq: number; position: Position }
  | { kind: "replay"; seq: number; events: Event[] }
  | { kind: "error"; code: "forbidden" | "invalid" };

function integerIn(value: number, min: number, max: number): boolean {
  return Number.isInteger(value) && value >= min && value <= max;
}

export function validMove({ commandId, expectedSeq, position }: Move): boolean {
  return (
    integerIn(commandId, 1, maxSequence) &&
    integerIn(expectedSeq, 0, maxSequence) &&
    integerIn(position.x, 0, 7) &&
    integerIn(position.y, 0, 7)
  );
}

export class Room {
  #seq = 0;
  #position: Position = Object.freeze({ x: 0, y: 0 });
  #history: Event[] = [];

  move(actor: Actor, command: Move): MoveResult {
    if (actor !== "alice") return { kind: "error", code: "forbidden" };
    const {
      commandId,
      expectedSeq,
      position: { x, y },
    } = command;
    if (!validMove(command)) return { kind: "error", code: "invalid" };

    const existing = this.#history.find(
      ({ command }) => command.commandId === commandId,
    );
    if (existing) {
      const previous = existing.command;
      if (
        previous.expectedSeq !== expectedSeq ||
        previous.position.x !== x ||
        previous.position.y !== y
      ) {
        return { kind: "error", code: "command_conflict" };
      }
      return { kind: "duplicate", event: existing };
    }
    if (expectedSeq !== this.#seq)
      return { kind: "error", code: "stale_sequence" };
    if (this.#seq === maxSequence)
      return { kind: "error", code: "sequence_exhausted" };

    this.#position = Object.freeze({ x, y });
    const admitted = Object.freeze({
      commandId,
      expectedSeq,
      position: this.#position,
    });
    const event = Object.freeze({ seq: ++this.#seq, command: admitted });
    this.#history.push(event);
    if (this.#history.length > historyLimit) this.#history.shift();
    return { kind: "applied", event };
  }

  recover(actor: Actor, after?: number): Recovery {
    if (actor !== "alice" && actor !== "bob")
      return { kind: "error", code: "forbidden" };
    if (after !== undefined && !integerIn(after, 0, this.#seq))
      return { kind: "error", code: "invalid" };
    if (after === undefined || after < this.#seq - this.#history.length) {
      return { kind: "snapshot", seq: this.#seq, position: this.#position };
    }
    return {
      kind: "replay",
      seq: this.#seq,
      events: this.#history.filter(({ seq }) => seq > after),
    };
  }
}
