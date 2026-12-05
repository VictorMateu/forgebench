type ItemId = Readonly<{ kind: "item"; value: string }>;
type JobId = Readonly<{ kind: "job"; value: string }>;
type Update = { description?: string | null };
type State =
  { kind: "active"; quantity: number } | { kind: "inactive"; quantity: 0 };
type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };

export function quantity(state: State): number {
  switch (state.kind) {
    case "active":
      return state.quantity;
    case "inactive":
      return 0;
    default:
      return state satisfies never;
  }
}

export function description(update: Update): string {
  if (update.description === undefined) return "preserve";
  if (update.description === null) return "clear";
  return update.description;
}

export function valueOf(id: ItemId): string {
  return id.value;
}

export function unwrapResult(result: Result<number, string>): number {
  if (result.ok) return result.value;
  return 0;
}

export function staticRejections(
  id: ItemId,
  job: JobId,
  state: State,
  result: Result<number, string>,
): void {
  // @ts-expect-error A present optional field cannot be undefined.
  description({ description: undefined });
  // @ts-expect-error The parameter is an object, so null is rejected.
  description(null);
  // @ts-expect-error The ID tag distinguishes the domain identifiers.
  valueOf(job);
  // @ts-expect-error A readonly property cannot be assigned through this reference.
  id.value = "different";
  // @ts-expect-error This branch cannot carry nonzero quantity.
  quantity({ kind: "inactive", quantity: 1 });
  // @ts-expect-error The discriminant must be checked before reading the success value.
  console.log(result.value);
  if (state.kind === "active") return;
  // @ts-expect-error The inactive branch remains, so this match is incomplete.
  console.log(state satisfies never);
}

// A plain number includes negatives and fractions. The active-state invariant needs runtime validation.
export const representableButInvalid: State = { kind: "active", quantity: -1 };
