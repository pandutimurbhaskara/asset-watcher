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

import { useI18n } from "../../../../infrastructure/i18n/I18nContext";
import { useTheme } from "../../../../infrastructure/theme/ThemeContext";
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
  onOpenSettings: () => void;
}

export function WatchlistListScreen({
  service,
  onOpenWatchlist,
  onOpenSettings,
}: WatchlistListScreenProps) {
  const { colors } = useTheme();
  const { t, locale } = useI18n();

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
  const tRef = useRef(t);
  tRef.current = t;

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
          message: describeError(err, tRef.current("couldNotLoadWatchlists")),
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
      setActionError(t("enterWatchlistNameError"));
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
      setActionError(describeError(err, t("couldNotCreateWatchlist")));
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
      setActionError(describeError(err, t("couldNotDeleteWatchlist")));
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
        <View style={styles.titleBlock}>
          <Text style={[styles.title, { color: colors.textPrimary }]} numberOfLines={1}>
            {t("appTitle")}
          </Text>
          <Text style={[styles.subtitle, { color: colors.textMuted }]}>
            {t("appSubtitle")}
          </Text>
        </View>
        <View style={styles.headerActions}>
          <Pressable
            style={({ pressed }) => [
              styles.headerBtn,
              { backgroundColor: colors.secondaryBtnBg },
              refreshing && styles.disabled,
              pressed && styles.pressed,
            ]}
            disabled={refreshing}
            onPress={handleRefresh}
            accessibilityLabel={t("refresh")}
          >
            <Text style={[styles.headerBtnText, { color: colors.secondaryBtnText }]}>
              {refreshing ? t("refreshing") : t("refresh")}
            </Text>
          </Pressable>
          <Pressable
            style={({ pressed }) => [
              styles.headerBtn,
              { backgroundColor: colors.secondaryBtnBg },
              pressed && styles.pressed,
            ]}
            onPress={onOpenSettings}
            accessibilityLabel={t("settings")}
          >
            <Text style={[styles.headerBtnText, { color: colors.secondaryBtnText }]}>
              ⚙
            </Text>
          </Pressable>
        </View>
      </View>

      <View
        style={[
          styles.createRow,
          {
            backgroundColor: colors.surfaceBg,
            borderBottomColor: colors.border,
          },
        ]}
      >
        <TextInput
          style={[
            styles.input,
            {
              backgroundColor: colors.inputBg,
              borderColor: colors.inputBorder,
              color: colors.textPrimary,
            },
          ]}
          value={newName}
          onChangeText={setNewName}
          placeholder={t("newWatchlistPlaceholder")}
          placeholderTextColor={colors.textMuted}
          editable={!creating}
          returnKeyType="done"
          onSubmitEditing={handleCreate}
        />
        <Pressable
          style={({ pressed }) => [
            styles.createBtn,
            { backgroundColor: colors.primaryBtnBg },
            creating && styles.disabled,
            pressed && styles.pressed,
          ]}
          disabled={creating}
          onPress={handleCreate}
        >
          <Text style={[styles.createBtnText, { color: colors.primaryBtnText }]}>
            {creating ? t("creating") : t("create")}
          </Text>
        </Pressable>
      </View>

      {actionError ? (
        <View
          style={[
            styles.actionError,
            {
              backgroundColor: colors.errorBg,
              borderColor: colors.errorBorder,
            },
          ]}
        >
          <Text style={[styles.actionErrorText, { color: colors.errorTitle }]}>
            {actionError}
          </Text>
        </View>
      ) : null}

      {state.kind === "loading" ? (
        <LoadingState label={t("loadingWatchlists")} />
      ) : state.kind === "error" ? (
        <ErrorState
          title={t("couldNotLoadWatchlistsTitle")}
          message={state.message}
          onRetry={() => void loadWatchlists()}
        />
      ) : state.kind === "empty" ? (
        <EmptyState
          title={t("noWatchlistsTitle")}
          subtitle={t("noWatchlistsSubtitle")}
        />
      ) : (
        <FlatList
          data={state.watchlists}
          extraData={{ confirmDeleteId, deletingId, locale, colors }}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor={colors.accent}
            />
          }
          renderItem={({ item }) => {
            const isDeleting = deletingId === item.id;
            const isConfirming = confirmDeleteId === item.id;
            const countLabel =
              item.itemCount === 1
                ? t("assetSingular", { count: item.itemCount })
                : t("assetPlural", { count: item.itemCount });

            return (
              <View
                style={[
                  styles.card,
                  {
                    backgroundColor: colors.surfaceBg,
                    borderColor: colors.border,
                  },
                ]}
              >
                <Pressable
                  style={({ pressed }) => [styles.cardMain, pressed && styles.pressed]}
                  onPress={() => {
                    setConfirmDeleteId(null);
                    onOpenWatchlist(item);
                  }}
                  disabled={isDeleting}
                >
                  <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>
                    {item.name}
                  </Text>
                  <Text style={[styles.cardMeta, { color: colors.textMuted }]}>
                    {countLabel}
                  </Text>
                </Pressable>
                {isConfirming ? (
                  <View style={styles.confirmGroup}>
                    <Pressable
                      style={({ pressed }) => [
                        styles.cancelBtn,
                        { backgroundColor: colors.secondaryBtnBg },
                        pressed && styles.pressed,
                      ]}
                      onPress={() => setConfirmDeleteId(null)}
                      disabled={deletingId !== null}
                      hitSlop={6}
                    >
                      <Text
                        style={[styles.cancelBtnText, { color: colors.secondaryBtnText }]}
                      >
                        {t("cancel")}
                      </Text>
                    </Pressable>
                    <Pressable
                      style={({ pressed }) => [
                        styles.confirmDeleteBtn,
                        { backgroundColor: colors.errorBtnBg },
                        isDeleting && styles.disabled,
                        pressed && styles.pressed,
                      ]}
                      disabled={deletingId !== null}
                      onPress={() => void handleDelete(item.id)}
                      hitSlop={6}
                    >
                      <Text
                        style={[
                          styles.confirmDeleteBtnText,
                          { color: colors.errorBtnText },
                        ]}
                      >
                        {t("confirm")}
                      </Text>
                    </Pressable>
                  </View>
                ) : (
                  <Pressable
                    style={({ pressed }) => [
                      styles.deleteBtn,
                      { backgroundColor: colors.dangerSoftBg },
                      isDeleting && styles.disabled,
                      pressed && styles.pressed,
                    ]}
                    disabled={deletingId !== null}
                    onPress={() => setConfirmDeleteId(item.id)}
                    hitSlop={6}
                  >
                    <Text
                      style={[styles.deleteBtnText, { color: colors.dangerSoftText }]}
                    >
                      {isDeleting ? t("deleting") : t("delete")}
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
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 12,
    borderBottomWidth: 1,
    gap: 10,
  },
  titleBlock: {
    flex: 1,
  },
  title: {
    fontSize: 21,
    fontWeight: "800",
  },
  subtitle: {
    fontSize: 13,
    marginTop: 2,
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  headerBtn: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 8,
  },
  headerBtnText: {
    fontSize: 13,
    fontWeight: "600",
  },
  createRow: {
    flexDirection: "row",
    padding: 16,
    gap: 8,
    borderBottomWidth: 1,
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
  },
  createBtn: {
    paddingHorizontal: 16,
    justifyContent: "center",
    borderRadius: 8,
  },
  createBtnText: {
    fontWeight: "600",
    fontSize: 14,
  },
  actionError: {
    marginHorizontal: 16,
    marginTop: 12,
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
  },
  actionErrorText: {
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
    borderWidth: 1,
    gap: 12,
  },
  cardMain: {
    flex: 1,
    gap: 3,
  },
  cardTitle: {
    fontSize: 17,
    fontWeight: "700",
  },
  cardMeta: {
    fontSize: 13,
  },
  deleteBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  deleteBtnText: {
    fontSize: 13,
    fontWeight: "600",
  },
  confirmGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  cancelBtn: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
  },
  cancelBtnText: {
    fontSize: 13,
    fontWeight: "600",
  },
  confirmDeleteBtn: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
  },
  confirmDeleteBtnText: {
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
