import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import type {
  WatchlistListScreenState,
  WatchlistSummary,
} from "../../business/models";
import { describeError } from "../../business/useCases";
import { mapWatchlistListToScreenState } from "../../data/mappers";
import type { WatchlistService } from "../../service/watchlistService";
import { EmptyState, ErrorState, LoadingState } from "../components/StateViews";

interface WatchlistListScreenProps {
  service: WatchlistService;
  onOpenWatchlist: (watchlist: WatchlistSummary) => void;
}

export function WatchlistListScreen({
  service,
  onOpenWatchlist,
}: WatchlistListScreenProps) {
  const [state, setState] = useState<WatchlistListScreenState>({ kind: "loading" });
  const [refreshing, setRefreshing] = useState(false);
  const [newName, setNewName] = useState("");
  const [creating, setCreating] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const loadIdRef = useRef(0);
  const creatingRef = useRef(false);
  const deletingRef = useRef(false);

  const loadWatchlists = useCallback(
    async (options?: { silent?: boolean }) => {
      const reqId = ++loadIdRef.current;
      setConfirmDeleteId(null);
      if (!options?.silent) {
        setState({ kind: "loading" });
      }
      setActionError(null);
      try {
        const dtos = await service.listWatchlists();
        if (reqId !== loadIdRef.current) return;
        setState(mapWatchlistListToScreenState(dtos));
      } catch (err) {
        if (reqId !== loadIdRef.current) return;
        setState({
          kind: "error",
          message: describeError(err, "Could not load watchlists."),
        });
      } finally {
        if (reqId === loadIdRef.current) {
          setRefreshing(false);
        }
      }
    },
    [service],
  );

  useEffect(() => {
    void loadWatchlists();
    return () => {
      loadIdRef.current += 1;
    };
  }, [loadWatchlists]);

  async function handleCreate() {
    if (creatingRef.current) return;
    const trimmed = newName.trim();
    if (!trimmed) {
      setActionError("Enter a watchlist name first.");
      return;
    }
    creatingRef.current = true;
    setCreating(true);
    setActionError(null);
    try {
      await service.createWatchlist(trimmed);
      setNewName("");
      await loadWatchlists({ silent: true });
    } catch (err) {
      setActionError(describeError(err, "Could not create watchlist."));
    } finally {
      creatingRef.current = false;
      setCreating(false);
    }
  }

  async function handleDelete(watchlistId: number) {
    if (deletingRef.current) return;
    deletingRef.current = true;
    setDeletingId(watchlistId);
    setConfirmDeleteId(null);
    setActionError(null);
    try {
      await service.deleteWatchlist(watchlistId);
      await loadWatchlists({ silent: true });
    } catch (err) {
      setActionError(describeError(err, "Could not delete watchlist."));
    } finally {
      deletingRef.current = false;
      setDeletingId(null);
    }
  }

  function handleRefresh() {
    setRefreshing(true);
    void loadWatchlists({ silent: true });
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>NanoStreet Watchlists</Text>
          <Text style={styles.subtitle}>Stocks & Crypto</Text>
        </View>
        <Pressable
          style={({ pressed }) => [
            styles.refreshBtn,
            refreshing && styles.disabled,
            pressed && styles.pressed,
          ]}
          disabled={refreshing}
          onPress={handleRefresh}
          accessibilityLabel="Refresh watchlists"
        >
          <Text style={styles.refreshBtnText}>{refreshing ? "Refreshing..." : "Refresh"}</Text>
        </Pressable>
      </View>

      <View style={styles.createRow}>
        <TextInput
          style={styles.input}
          value={newName}
          onChangeText={setNewName}
          placeholder="New watchlist name (e.g. Core)"
          placeholderTextColor="#94A3B8"
          editable={!creating}
          returnKeyType="done"
          onSubmitEditing={handleCreate}
        />
        <Pressable
          style={({ pressed }) => [
            styles.createBtn,
            creating && styles.disabled,
            pressed && styles.pressed,
          ]}
          disabled={creating}
          onPress={handleCreate}
        >
          <Text style={styles.createBtnText}>{creating ? "Creating..." : "Create"}</Text>
        </Pressable>
      </View>

      {actionError ? (
        <View style={styles.actionError}>
          <Text style={styles.actionErrorText}>{actionError}</Text>
        </View>
      ) : null}

      {state.kind === "loading" ? (
        <LoadingState label="Loading watchlists..." />
      ) : state.kind === "error" ? (
        <ErrorState
          title="Could not load watchlists"
          message={state.message}
          onRetry={() => void loadWatchlists()}
        />
      ) : state.kind === "empty" ? (
        <EmptyState
          title="No watchlists yet"
          subtitle="Create a named watchlist above to start tracking stocks and crypto."
        />
      ) : (
        <FlatList
          data={state.watchlists}
          extraData={{ confirmDeleteId, deletingId }}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />
          }
          renderItem={({ item }) => {
            const isDeleting = deletingId === item.id;
            const isConfirming = confirmDeleteId === item.id;
            return (
              <View style={styles.card}>
                <Pressable
                  style={({ pressed }) => [styles.cardMain, pressed && styles.pressed]}
                  onPress={() => {
                    setConfirmDeleteId(null);
                    onOpenWatchlist(item);
                  }}
                  disabled={isDeleting}
                >
                  <Text style={styles.cardTitle}>{item.name}</Text>
                  <Text style={styles.cardMeta}>
                    {item.itemCount} {item.itemCount === 1 ? "asset" : "assets"}
                  </Text>
                </Pressable>
                {isConfirming ? (
                  <View style={styles.confirmGroup}>
                    <Pressable
                      style={({ pressed }) => [styles.cancelBtn, pressed && styles.pressed]}
                      onPress={() => setConfirmDeleteId(null)}
                      disabled={deletingId !== null}
                      hitSlop={6}
                    >
                      <Text style={styles.cancelBtnText}>Cancel</Text>
                    </Pressable>
                    <Pressable
                      style={({ pressed }) => [
                        styles.confirmDeleteBtn,
                        isDeleting && styles.disabled,
                        pressed && styles.pressed,
                      ]}
                      disabled={deletingId !== null}
                      onPress={() => void handleDelete(item.id)}
                      hitSlop={6}
                    >
                      <Text style={styles.confirmDeleteBtnText}>Confirm</Text>
                    </Pressable>
                  </View>
                ) : (
                  <Pressable
                    style={({ pressed }) => [
                      styles.deleteBtn,
                      isDeleting && styles.disabled,
                      pressed && styles.pressed,
                    ]}
                    disabled={deletingId !== null}
                    onPress={() => setConfirmDeleteId(item.id)}
                    hitSlop={6}
                  >
                    <Text style={styles.deleteBtnText}>
                      {isDeleting ? "Deleting..." : "Delete"}
                    </Text>
                  </Pressable>
                )}
              </View>
            );
          }}
        />
      )}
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
    paddingTop: 14,
    paddingBottom: 12,
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: "#E2E8F0",
    gap: 12,
  },
  refreshBtn: {
    backgroundColor: "#F1F5F9",
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  refreshBtnText: {
    color: "#334155",
    fontSize: 13,
    fontWeight: "600",
  },
  title: {
    fontSize: 22,
    fontWeight: "800",
    color: "#0F172A",
  },
  subtitle: {
    fontSize: 13,
    color: "#64748B",
    marginTop: 2,
  },
  createRow: {
    flexDirection: "row",
    padding: 16,
    gap: 8,
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: "#E2E8F0",
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: "#0F172A",
    backgroundColor: "#FFFFFF",
  },
  createBtn: {
    backgroundColor: "#0F172A",
    paddingHorizontal: 16,
    justifyContent: "center",
    borderRadius: 8,
  },
  createBtnText: {
    color: "#FFFFFF",
    fontWeight: "600",
    fontSize: 14,
  },
  actionError: {
    marginHorizontal: 16,
    marginTop: 12,
    padding: 10,
    borderRadius: 8,
    backgroundColor: "#FEF2F2",
    borderWidth: 1,
    borderColor: "#DC2626",
  },
  actionErrorText: {
    color: "#991B1B",
    fontSize: 13,
    fontWeight: "500",
  },
  listContent: {
    padding: 16,
    gap: 10,
  },
  card: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 16,
    borderRadius: 12,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    gap: 12,
  },
  cardMain: {
    flex: 1,
    gap: 3,
  },
  cardTitle: {
    fontSize: 17,
    fontWeight: "700",
    color: "#0F172A",
  },
  cardMeta: {
    fontSize: 13,
    color: "#64748B",
  },
  deleteBtn: {
    backgroundColor: "#FEE2E2",
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  deleteBtnText: {
    color: "#B91C1C",
    fontSize: 13,
    fontWeight: "600",
  },
  confirmGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  cancelBtn: {
    backgroundColor: "#F1F5F9",
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
  },
  cancelBtnText: {
    color: "#334155",
    fontSize: 13,
    fontWeight: "600",
  },
  confirmDeleteBtn: {
    backgroundColor: "#DC2626",
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
  },
  confirmDeleteBtnText: {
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
});
