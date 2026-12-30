import { ApiError } from "../../../infrastructure/http/client";
import type { ReorderRequestDto } from "../service/watchlistService";
import type { WatchlistItem } from "./models";

export function moveItem(
  items: readonly WatchlistItem[],
  index: number,
  direction: "up" | "down",
): WatchlistItem[] | null {
  if (index < 0 || index >= items.length) {
    return null;
  }
  const targetIndex = direction === "up" ? index - 1 : index + 1;
  if (targetIndex < 0 || targetIndex >= items.length) {
    return null;
  }

  const next = items.map((item) => ({ ...item }));
  const [moved] = next.splice(index, 1);
  next.splice(targetIndex, 0, moved);
  return next.map((item, pos) => ({ ...item, position: pos }));
}

export function buildReorderPayload(
  expectedVersion: number,
  items: readonly WatchlistItem[],
): ReorderRequestDto {
  return {
    expected_version: expectedVersion,
    item_ids: items.map((item) => item.id),
  };
}

export function isReorderConflict(error: unknown): boolean {
  return error instanceof ApiError && error.isConflict;
}

export function describeError(error: unknown, fallback: string): string {
  if (error instanceof ApiError && error.detail.trim()) {
    return error.detail;
  }
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }
  return fallback;
}
