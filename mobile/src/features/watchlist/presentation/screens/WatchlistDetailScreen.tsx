import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";

import {
  assetKey,
  type SortMode,
  type WatchlistDetailScreenState,
} from "../../business/models";
import { getDisplayedItems } from "../../business/sorting";
import {
  buildReorderPayload,
  describeError,
  isReorderConflict,
  moveItem,
} from "../../business/useCases";
import { mapWatchlistDetailToScreenState } from "../../data/mappers";
import type { WatchlistService } from "../../service/watchlistService";
import { SearchModal } from "../components/SearchModal";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  PartialDataBanner,
} from "../components/StateViews";
import { WatchlistItemRow } from "../components/WatchlistItemRow";

interface WatchlistDetailScreenProps {
  watchlistId: number;
  initialName: string;
  service: WatchlistService;
  onBack: () => void;
}

interface ActionBanner {
  tone: "conflict" | "error";
  message: string;
}

export function WatchlistDetailScreen({
  watchlistId,
  initialName,
  service,
  onBack,
}: WatchlistDetailScreenProps) {
  const [state, setState] = useState<WatchlistDetailScreenState>({ kind: "loading" });
  const [sortMode, setSortMode] = useState<SortMode>("saved");
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmRemoveId, setConfirmRemoveId] = useState<number | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [actionBanner, setActionBanner] = useState<ActionBanner | null>(null);
  const loadIdRef = useRef(0);
  const busyRef = useRef(false);

  const loadDetail = useCallback(
    async (options?: { silent?: boolean; keepBanner?: boolean }) => {
      const reqId = ++loadIdRef.current;
      setConfirmRemoveId(null);
      if (!options?.silent) {
        setState({ kind: "loading" });
      }
      if (!options?.keepBanner) {
        setActionBanner(null);
      }
      try {
        const dto = await service.getWatchlistDetail(watchlistId);
        if (reqId !== loadIdRef.current) return;
        setState(mapWatchlistDetailToScreenState(dto));
      } catch (err) {
        if (reqId !== loadIdRef.current) return;
        setState({
          kind: "error",
          message: describeError(err, "Could not load watchlist."),
        });
      } finally {
        if (reqId === loadIdRef.current) {
          setRefreshing(false);
        }
      }
    },
    [service, watchlistId],
  );

  useEffect(() => {
    void loadDetail();
    return () => {
      loadIdRef.current += 1;
    };
  }, [loadDetail]);

  const savedItems = state.kind === "ready" ? state.items : [];
  const displayedItems = useMemo(
    () => getDisplayedItems(savedItems, sortMode),
    [savedItems, sortMode],
  );
  const existingKeys = useMemo(
    () => new Set(savedItems.map((item) => assetKey(item.assetType, item.providerId))),
    [savedItems],
  );

  const title =
    state.kind === "ready" || state.kind === "empty"
      ? state.watchlist.name
      : initialName;

  async function handleMove(index: number, direction: "up" | "down") {
    if (busyRef.current || state.kind !== "ready" || sortMode !== "saved") return;

    const orderedSaved = getDisplayedItems(state.items, "saved");
    const nextItems = moveItem(orderedSaved, index, direction);
    if (!nextItems) return;

    busyRef.current = true;
    setBusy(true);
    setConfirmRemoveId(null);
    setActionBanner(null);
    try {
      const payload = buildReorderPayload(state.watchlist.version, nextItems);
      const response = await service.reorderItems(watchlistId, payload);
      // Invalidate any earlier in-flight refresh so it cannot revert this saved order.
      loadIdRef.current += 1;
      setRefreshing(false);
      setState((prev) =>
        prev.kind === "ready"
          ? {
              ...prev,
              watchlist: { ...prev.watchlist, version: response.version },
              items: nextItems,
            }
          : prev,
      );
    } catch (err) {
      if (isReorderConflict(err)) {
        setActionBanner({
          tone: "conflict",
          message:
            "This watchlist was updated elsewhere. Reloaded the latest items — please try your reorder again.",
        });
        await loadDetail({ silent: true, keepBanner: true });
      } else {
        setActionBanner({
          tone: "error",
          message: describeError(err, "Could not save the new order."),
        });
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function handleRemove(itemId: number) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setConfirmRemoveId(null);
    setActionBanner(null);
    try {
      await service.removeItem(watchlistId, itemId);
      await loadDetail({ silent: true });
    } catch (err) {
      setActionBanner({
        tone: "error",
        message: describeError(err, "Could not remove asset."),
      });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  function handleRefresh() {
    if (busyRef.current) return;
    setRefreshing(true);
    void loadDetail({ silent: true });
  }

  const canAddAssets = state.kind === "ready" || state.kind === "empty";

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Pressable
          style={({ pressed }) => [pressed && styles.pressed]}
          onPress={onBack}
          hitSlop={8}
        >
          <Text style={styles.backText}>← Back</Text>
        </Pressable>
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        <View style={styles.headerActions}>
          <Pressable
            style={({ pressed }) => [
              styles.refreshBtn,
              (refreshing || busy) && styles.disabled,
              pressed && styles.pressed,
            ]}
            disabled={refreshing || busy}
            onPress={handleRefresh}
            accessibilityLabel="Refresh prices"
          >
            <Text style={styles.refreshBtnText}>{refreshing ? "..." : "Refresh"}</Text>
          </Pressable>
          <Pressable
            style={({ pressed }) => [
              styles.addBtn,
              !canAddAssets && styles.disabled,
              pressed && styles.pressed,
            ]}
            disabled={!canAddAssets}
            onPress={() => {
              setConfirmRemoveId(null);
              setSearchOpen(true);
            }}
          >
            <Text style={styles.addBtnText}>+ Add</Text>
          </Pressable>
        </View>
      </View>

      {state.kind === "ready" ? (
        <View style={styles.sortBar}>
          <Pressable
            style={({ pressed }) => [
              styles.sortPill,
              sortMode === "saved" && styles.sortPillActive,
              pressed && styles.pressed,
            ]}
            onPress={() => {
              setConfirmRemoveId(null);
              setSortMode("saved");
            }}
          >
            <Text
              style={[
                styles.sortPillText,
                sortMode === "saved" && styles.sortPillTextActive,
              ]}
            >
              Saved Order
            </Text>
          </Pressable>
          <Pressable
            style={({ pressed }) => [
              styles.sortPill,
              sortMode === "daily_change_desc" && styles.sortPillActive,
              pressed && styles.pressed,
            ]}
            onPress={() => {
              setConfirmRemoveId(null);
              setSortMode("daily_change_desc");
            }}
          >
            <Text
              style={[
                styles.sortPillText,
                sortMode === "daily_change_desc" && styles.sortPillTextActive,
              ]}
            >
              Daily Change ↓
            </Text>
          </Pressable>
        </View>
      ) : null}

      {state.kind === "ready" && sortMode === "daily_change_desc" ? (
        <Text style={styles.sortHint}>
          Highest daily change first (missing values at bottom). Switch to Saved Order to reorder.
        </Text>
      ) : null}

      {actionBanner ? (
        <View
          style={[
            styles.actionBanner,
            actionBanner.tone === "conflict"
              ? styles.conflictBanner
              : styles.errorBanner,
          ]}
        >
          <Text
            style={
              actionBanner.tone === "conflict"
                ? styles.conflictText
                : styles.errorText
            }
          >
            {actionBanner.message}
          </Text>
        </View>
      ) : null}

      {state.kind === "loading" ? (
        <LoadingState label="Loading watchlist prices..." />
      ) : state.kind === "error" ? (
        <ErrorState
          title="Could not load watchlist"
          message={state.message}
          onRetry={() => void loadDetail()}
        />
      ) : state.kind === "empty" ? (
        <EmptyState
          title="This watchlist is empty"
          subtitle="Search for stocks (like BRK.B or ETH) or crypto (like Ethereum) to add your first asset."
          actionLabel="Search & Add Asset"
          onAction={() => setSearchOpen(true)}
        />
      ) : (
        <FlatList
          data={displayedItems}
          extraData={{ sortMode, busy, confirmRemoveId }}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />
          }
          ListHeaderComponent={
            state.partialBanner ? (
              <PartialDataBanner
                banner={state.partialBanner}
                onRefresh={handleRefresh}
              />
            ) : undefined
          }
          renderItem={({ item, index }) => (
            <WatchlistItemRow
              item={item}
              canReorder={sortMode === "saved"}
              isFirst={index === 0}
              isLast={index === displayedItems.length - 1}
              isBusy={busy}
              confirmingRemove={confirmRemoveId === item.id}
              onMoveUp={() => void handleMove(index, "up")}
              onMoveDown={() => void handleMove(index, "down")}
              onRequestRemove={() => setConfirmRemoveId(item.id)}
              onCancelRemove={() => setConfirmRemoveId(null)}
              onConfirmRemove={() => void handleRemove(item.id)}
            />
          )}
        />
      )}

      <SearchModal
        visible={searchOpen}
        watchlistId={watchlistId}
        service={service}
        existingKeys={existingKeys}
        onAdded={() => {
          void loadDetail({ silent: true });
        }}
        onClose={() => setSearchOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F8FAFC",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: "#E2E8F0",
    gap: 12,
  },
  backText: {
    fontSize: 15,
    fontWeight: "600",
    color: "#1D4ED8",
  },
  title: {
    flex: 1,
    fontSize: 18,
    fontWeight: "700",
    color: "#0F172A",
    textAlign: "center",
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  refreshBtn: {
    backgroundColor: "#F1F5F9",
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
  },
  refreshBtnText: {
    color: "#334155",
    fontSize: 13,
    fontWeight: "600",
  },
  addBtn: {
    backgroundColor: "#0F172A",
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  addBtnText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "600",
  },
  disabled: {
    opacity: 0.5,
  },
  pressed: {
    opacity: 0.72,
  },
  sortBar: {
    flexDirection: "row",
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 8,
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: "#E2E8F0",
  },
  sortPill: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: "#F1F5F9",
    alignItems: "center",
  },
  sortPillActive: {
    backgroundColor: "#1D4ED8",
  },
  sortPillText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#334155",
  },
  sortPillTextActive: {
    color: "#FFFFFF",
  },
  sortHint: {
    paddingHorizontal: 16,
    paddingTop: 8,
    fontSize: 12,
    color: "#64748B",
  },
  actionBanner: {
    marginHorizontal: 16,
    marginTop: 10,
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
  },
  conflictBanner: {
    backgroundColor: "#EFF6FF",
    borderColor: "#3B82F6",
  },
  conflictText: {
    color: "#1E40AF",
    fontSize: 13,
    fontWeight: "500",
  },
  errorBanner: {
    backgroundColor: "#FEF2F2",
    borderColor: "#DC2626",
  },
  errorText: {
    color: "#991B1B",
    fontSize: 13,
    fontWeight: "500",
  },
  listContent: {
    paddingVertical: 8,
    paddingBottom: 28,
  },
});
