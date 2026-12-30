import type { SortMode, WatchlistItem } from "./models";

export function getDisplayedItems(
  savedItems: readonly WatchlistItem[],
  sortMode: SortMode,
): WatchlistItem[] {
  const copy = [...savedItems];

  if (sortMode === "saved") {
    return copy.sort((a, b) => a.position - b.position);
  }

  return copy.sort((a, b) => {
    const aHas = a.dailyChangePercent !== null && Number.isFinite(a.dailyChangePercent);
    const bHas = b.dailyChangePercent !== null && Number.isFinite(b.dailyChangePercent);

    if (aHas && !bHas) return -1;
    if (!aHas && bHas) return 1;
    if (!aHas && !bHas) return a.position - b.position;

    const diff = (b.dailyChangePercent as number) - (a.dailyChangePercent as number);
    if (diff !== 0) return diff;
    return a.position - b.position;
  });
}
