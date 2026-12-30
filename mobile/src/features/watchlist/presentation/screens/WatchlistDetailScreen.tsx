import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { useI18n } from "../../../../infrastructure/i18n/I18nContext";
import { useTheme } from "../../../../infrastructure/theme/ThemeContext";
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
  onOpenSettings: () => void;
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
  onOpenSettings,
}: WatchlistDetailScreenProps) {
  const { colors } = useTheme();
  const { t, locale } = useI18n();

  const [state, setState] = useState<WatchlistDetailScreenState>({ kind: "loading" });
  const [sortMode, setSortMode] = useState<SortMode>("saved");
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmRemoveId, setConfirmRemoveId] = useState<number | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [actionBanner, setActionBanner] = useState<ActionBanner | null>(null);
  const loadIdRef = useRef(0);
  const busyRef = useRef(false);
  const tRef = useRef(t);
  tRef.current = t;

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
          message: describeError(err, tRef.current("couldNotLoadWatchlist")),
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
          message: t("reorderConflictMessage"),
        });
        await loadDetail({ silent: true, keepBanner: true });
      } else {
        setActionBanner({
          tone: "error",
          message: describeError(err, t("couldNotSaveOrder")),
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
        message: describeError(err, t("couldNotRemoveAsset")),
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
    <View style={[styles.container, { backgroundColor: colors.screenBg }]}>
      <View
        style={[
          styles.header,
          {
            backgroundColor: colors.surfaceBg,
            borderBottomColor: colors.border,
          },
        ]}
      >
        <Pressable
          style={({ pressed }) => [pressed && styles.pressed]}
          onPress={onBack}
          hitSlop={8}
        >
          <Text style={[styles.backText, { color: colors.accent }]}>{t("back")}</Text>
        </Pressable>
        <Text style={[styles.title, { color: colors.textPrimary }]} numberOfLines={1}>
          {title}
        </Text>
        <View style={styles.headerActions}>
          <Pressable
            style={({ pressed }) => [
              styles.refreshBtn,
              { backgroundColor: colors.secondaryBtnBg },
              (refreshing || busy) && styles.disabled,
              pressed && styles.pressed,
            ]}
            disabled={refreshing || busy}
            onPress={handleRefresh}
            accessibilityLabel={t("refresh")}
          >
            <Text style={[styles.refreshBtnText, { color: colors.secondaryBtnText }]}>
              {refreshing ? "..." : t("refresh")}
            </Text>
          </Pressable>
          <Pressable
            style={({ pressed }) => [
              styles.addBtn,
              { backgroundColor: colors.primaryBtnBg },
              !canAddAssets && styles.disabled,
              pressed && styles.pressed,
            ]}
            disabled={!canAddAssets}
            onPress={() => {
              setConfirmRemoveId(null);
              setSearchOpen(true);
            }}
          >
            <Text style={[styles.addBtnText, { color: colors.primaryBtnText }]}>
              {t("addButton")}
            </Text>
          </Pressable>
          <Pressable
            style={({ pressed }) => [
              styles.refreshBtn,
              { backgroundColor: colors.secondaryBtnBg },
              pressed && styles.pressed,
            ]}
            onPress={onOpenSettings}
            accessibilityLabel={t("settings")}
          >
            <Text style={[styles.refreshBtnText, { color: colors.secondaryBtnText }]}>
              ⚙
            </Text>
          </Pressable>
        </View>
      </View>

      {state.kind === "ready" ? (
        <View
          style={[
            styles.sortBar,
            {
              backgroundColor: colors.surfaceBg,
              borderBottomColor: colors.border,
            },
          ]}
        >
          <Pressable
            style={({ pressed }) => [
              styles.sortPill,
              {
                backgroundColor:
                  sortMode === "saved" ? colors.accent : colors.secondaryBtnBg,
              },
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
                {
                  color:
                    sortMode === "saved" ? colors.accentText : colors.secondaryBtnText,
                },
              ]}
            >
              {t("savedOrder")}
            </Text>
          </Pressable>
          <Pressable
            style={({ pressed }) => [
              styles.sortPill,
              {
                backgroundColor:
                  sortMode === "daily_change_desc"
                    ? colors.accent
                    : colors.secondaryBtnBg,
              },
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
                {
                  color:
                    sortMode === "daily_change_desc"
                      ? colors.accentText
                      : colors.secondaryBtnText,
                },
              ]}
            >
              {t("dailyChangeDesc")}
            </Text>
          </Pressable>
        </View>
      ) : null}

      {state.kind === "ready" && sortMode === "daily_change_desc" ? (
        <Text style={[styles.sortHint, { color: colors.textMuted }]}>
          {t("sortHint")}
        </Text>
      ) : null}

      {actionBanner ? (
        <View
          style={[
            styles.actionBanner,
            actionBanner.tone === "conflict"
              ? {
                  backgroundColor: colors.conflictBg,
                  borderColor: colors.conflictBorder,
                }
              : {
                  backgroundColor: colors.errorBg,
                  borderColor: colors.errorBorder,
                },
          ]}
        >
          <Text
            style={[
              styles.bannerText,
              {
                color:
                  actionBanner.tone === "conflict"
                    ? colors.conflictText
                    : colors.errorTitle,
              },
            ]}
          >
            {actionBanner.message}
          </Text>
        </View>
      ) : null}

      {state.kind === "loading" ? (
        <LoadingState label={t("loadingPrices")} />
      ) : state.kind === "error" ? (
        <ErrorState
          title={t("couldNotLoadWatchlistTitle")}
          message={state.message}
          onRetry={() => void loadDetail()}
        />
      ) : state.kind === "empty" ? (
        <EmptyState
          title={t("emptyWatchlistTitle")}
          subtitle={t("emptyWatchlistSubtitle")}
          actionLabel={t("searchAndAddCta")}
          onAction={() => setSearchOpen(true)}
        />
      ) : (
        <FlatList
          data={displayedItems}
          extraData={{ sortMode, busy, confirmRemoveId, locale, colors }}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor={colors.accent}
            />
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
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    gap: 8,
  },
  backText: {
    fontSize: 15,
    fontWeight: "600",
  },
  title: {
    flex: 1,
    fontSize: 17,
    fontWeight: "700",
    textAlign: "center",
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  refreshBtn: {
    paddingHorizontal: 9,
    paddingVertical: 7,
    borderRadius: 8,
  },
  refreshBtnText: {
    fontSize: 13,
    fontWeight: "600",
  },
  addBtn: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
  },
  addBtnText: {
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
    borderBottomWidth: 1,
  },
  sortPill: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: "center",
  },
  sortPillText: {
    fontSize: 13,
    fontWeight: "600",
  },
  sortHint: {
    paddingHorizontal: 16,
    paddingTop: 8,
    fontSize: 12,
  },
  actionBanner: {
    marginHorizontal: 16,
    marginTop: 10,
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
  },
  bannerText: {
    fontSize: 13,
    fontWeight: "500",
  },
  listContent: {
    paddingVertical: 8,
    paddingBottom: 28,
  },
});
