/*
 * MemPal Plugin for Obsidian
 * Copyright (c) 2024-2026 Jenner Hanni
 * SPDX-License-Identifier: GPL-3.0-only
 */

/** A linear back/forward stack with a size cap. Knows nothing about Obsidian. */
export class History<T> {
  private entries: T[] = [];
  private index = -1;

  constructor(
    private readonly max = 100,
    private readonly same: (a: T, b: T) => boolean = (a, b) => a === b,
  ) {}

  get canBack(): boolean { return this.index > 0; }
  get canForward(): boolean { return this.index < this.entries.length - 1; }

  /** Adds an entry, dropping forward history. Skips consecutive duplicates. */
  push(entry: T): void {
    this.entries.splice(this.index + 1);
    const last = this.entries[this.entries.length - 1];
    if (last !== undefined && this.same(last, entry)) return;
    this.entries.push(entry);
    if (this.entries.length > this.max) this.entries.shift();
    this.index = this.entries.length - 1;
  }

  back(): T | undefined {
    return this.canBack ? this.entries[--this.index] : undefined;
  }

  forward(): T | undefined {
    return this.canForward ? this.entries[++this.index] : undefined;
  }

  /** Removes every entry matching the predicate, keeping the cursor on the same position. */
  prune(remove: (entry: T) => boolean): void {
    const keptUpToCursor = this.entries.slice(0, this.index + 1).filter((e) => !remove(e)).length;
    this.entries = this.entries.filter((e) => !remove(e));
    this.index = this.entries.length ? Math.max(keptUpToCursor - 1, 0) : -1;
  }
}