interface Disposable {
  dispose(): void;
}

/** A resource is retained once per scope, even if several objects in that scope share it. */
export class ResourceManager {
  private readonly references = new Map<Disposable, number>();

  createScope(): ResourceScope {
    return new ResourceScope(this);
  }

  retain(item: Disposable): void {
    this.references.set(item, (this.references.get(item) ?? 0) + 1);
  }

  release(item: Disposable): void {
    const count = this.references.get(item);
    if (!count) return;
    if (count > 1) {
      this.references.set(item, count - 1);
      return;
    }
    this.references.delete(item);
    item.dispose();
  }
}

export class ResourceScope {
  private readonly items = new Set<Disposable>();
  private disposed = false;

  constructor(private readonly manager: ResourceManager) {}

  use<T extends Disposable>(item: T): T {
    if (this.disposed) throw new Error("Resource scope is closed");
    if (!this.items.has(item)) {
      this.items.add(item);
      this.manager.retain(item);
    }
    return item;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    const failures: unknown[] = [];
    for (const item of [...this.items].reverse()) {
      try {
        this.manager.release(item);
      } catch (error) {
        failures.push(error);
      }
    }
    this.items.clear();
    if (failures.length)
      throw new AggregateError(failures, "Resource disposal failed");
  }
}
