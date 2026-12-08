export function assertId(id: string, kind: string): void {
  if (typeof id !== "string" || id.trim().length === 0) {
    throw new TypeError(`${kind} ID must be a nonempty string`);
  }
}

export function indexById<T>(
  records: readonly T[],
  getId: (record: T) => string,
  kind: string,
): Map<string, T> {
  const index = new Map<string, T>();
  for (const record of records) {
    const id = getId(record);
    assertId(id, kind);
    if (index.has(id)) throw new Error(`Duplicate ${kind} ID: ${id}`);
    index.set(id, record);
  }
  return index;
}
