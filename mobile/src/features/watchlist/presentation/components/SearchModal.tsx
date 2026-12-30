import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useI18n } from "../../../../infrastructure/i18n/I18nContext";
import { useTheme } from "../../../../infrastructure/theme/ThemeContext";
import {
  assetKey,
  type SearchResultItem,
} from "../../business/models";
import { describeError } from "../../business/useCases";
import { mapSearchResponse } from "../../data/mappers";
import type { WatchlistService } from "../../service/watchlistService";

interface SearchModalProps {
  visible: boolean;
  watchlistId: number;
  service: WatchlistService;
  existingKeys: ReadonlySet<string>;
  onAdded: () => void;
  onClose: () => void;
}

export function SearchModal({
  visible,
  watchlistId,
  service,
  existingKeys,
  onAdded,
  onClose,
}: SearchModalProps) {
  const { colors } = useTheme();
  const { t, locale } = useI18n();

  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [addingKey, setAddingKey] = useState<string | null>(null);
  const [addedKeys, setAddedKeys] = useState<Set<string>>(() => new Set());
  const [lastAddedMessage, setLastAddedMessage] = useState<string | null>(null);
  const [results, setResults] = useState<SearchResultItem[]>([]);
  const [providerWarnings, setProviderWarnings] = useState<string[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const requestIdRef = useRef(0);
  const sessionIdRef = useRef(0);
  const addingRef = useRef(false);

  useEffect(() => {
    if (!visible) {
      requestIdRef.current += 1;
      sessionIdRef.current += 1;
      addingRef.current = false;
      setQuery("");
      setSearching(false);
      setResults([]);
      setProviderWarnings([]);
      setHasSearched(false);
      setErrorMsg(null);
      setAddingKey(null);
      setAddedKeys(new Set());
      setLastAddedMessage(null);
    }
  }, [visible]);

  async function handleSearch() {
    const trimmed = query.trim();
    if (!trimmed) {
      setErrorMsg(t("searchEmptyInputError"));
      return;
    }

    const reqId = ++requestIdRef.current;
    setSearching(true);
    setErrorMsg(null);
    setLastAddedMessage(null);
    try {
      const dto = await service.searchAssets(trimmed);
      if (reqId !== requestIdRef.current) return;
      const mapped = mapSearchResponse(dto);
      setResults(mapped.results);
      setProviderWarnings(mapped.providerWarnings);
      setHasSearched(true);
    } catch (err) {
      if (reqId !== requestIdRef.current) return;
      setErrorMsg(describeError(err, t("searchFailedError")));
      setResults([]);
      setProviderWarnings([]);
    } finally {
      if (reqId === requestIdRef.current) {
        setSearching(false);
      }
    }
  }

  async function handleAdd(item: SearchResultItem) {
    if (addingRef.current) return;
    const key = assetKey(item.assetType, item.providerId);
    const sessionId = sessionIdRef.current;
    addingRef.current = true;
    setAddingKey(key);
    setErrorMsg(null);
    try {
      await service.addItem(watchlistId, {
        asset_type: item.assetType,
        provider_id: item.providerId,
        symbol: item.symbol,
        name: item.name,
        exchange_or_market: item.exchangeOrMarket,
      });
      onAdded();
      if (sessionId === sessionIdRef.current) {
        setAddedKeys((prev) => {
          const next = new Set(prev);
          next.add(key);
          return next;
        });
        const assetLabel =
          item.assetType === "stock" ? t("stockBadge") : t("cryptoBadge");
        setLastAddedMessage(
          t("addedAssetBanner", { symbol: item.symbol, assetType: assetLabel }),
        );
      }
    } catch (err) {
      if (sessionId === sessionIdRef.current) {
        setErrorMsg(describeError(err, t("couldNotAddAsset", { symbol: item.symbol })));
      }
    } finally {
      if (sessionId === sessionIdRef.current) {
        addingRef.current = false;
        setAddingKey(null);
      }
    }
  }

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={[styles.outer, { backgroundColor: colors.outerBg }]}>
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
            <Text style={[styles.title, { color: colors.textPrimary }]}>
              {t("searchModalTitle")}
            </Text>
            <Pressable
              style={({ pressed }) => [pressed && styles.pressed]}
              onPress={onClose}
              hitSlop={8}
            >
              <Text style={[styles.closeText, { color: colors.accent }]}>
                {addedKeys.size > 0
                  ? t("doneWithCount", { count: addedKeys.size })
                  : t("done")}
              </Text>
            </Pressable>
          </View>

          <View
            style={[
              styles.searchRow,
              {
                backgroundColor: colors.surfaceBg,
                borderBottomColor: colors.border,
              },
            ]}
          >
            <View
              style={[
                styles.inputWrap,
                {
                  backgroundColor: colors.inputBg,
                  borderColor: colors.inputBorder,
                },
              ]}
            >
              <TextInput
                style={[styles.input, { color: colors.textPrimary }]}
                value={query}
                onChangeText={setQuery}
                placeholder={t("searchPlaceholder")}
                placeholderTextColor={colors.textMuted}
                autoCapitalize="characters"
                autoCorrect={false}
                returnKeyType="search"
                onSubmitEditing={handleSearch}
              />
              {query.length > 0 ? (
                <Pressable
                  style={({ pressed }) => [styles.clearBtn, pressed && styles.pressed]}
                  onPress={() => {
                    setQuery("");
                    setErrorMsg(null);
                  }}
                  hitSlop={6}
                  accessibilityLabel="Clear search query"
                >
                  <Text style={[styles.clearBtnText, { color: colors.textMuted }]}>
                    ✕
                  </Text>
                </Pressable>
              ) : null}
            </View>
            <Pressable
              style={({ pressed }) => [
                styles.searchBtn,
                { backgroundColor: colors.primaryBtnBg },
                searching && styles.disabled,
                pressed && styles.pressed,
              ]}
              disabled={searching}
              onPress={handleSearch}
            >
              <Text style={[styles.searchBtnText, { color: colors.primaryBtnText }]}>
                {t("searchButton")}
              </Text>
            </Pressable>
          </View>

          {lastAddedMessage ? (
            <View
              style={[
                styles.successBanner,
                {
                  backgroundColor: colors.successBg,
                  borderColor: colors.successBorder,
                },
              ]}
            >
              <Text style={[styles.successText, { color: colors.successText }]}>
                {lastAddedMessage}
              </Text>
            </View>
          ) : null}

          {errorMsg ? (
            <View
              style={[
                styles.errorBanner,
                {
                  backgroundColor: colors.errorBg,
                  borderColor: colors.errorBorder,
                },
              ]}
            >
              <Text style={[styles.errorText, { color: colors.errorTitle }]}>
                {errorMsg}
              </Text>
            </View>
          ) : null}

          {providerWarnings.length > 0 ? (
            <View
              style={[
                styles.warningBanner,
                {
                  backgroundColor: colors.warningBg,
                  borderColor: colors.warningBorder,
                },
              ]}
            >
              <Text style={[styles.warningTitle, { color: colors.warningTitle }]}>
                {t("partialSearchTitle")}
              </Text>
              {providerWarnings.map((w, idx) => (
                <Text
                  key={`${idx}-${w}`}
                  style={[styles.warningText, { color: colors.warningText }]}
                >
                  • {w}
                </Text>
              ))}
            </View>
          ) : null}

          {searching ? (
            <View style={styles.center}>
              <ActivityIndicator size="large" color={colors.accent} />
              <Text style={[styles.hint, { color: colors.textSecondary }]}>
                {t("searchingHint")}
              </Text>
            </View>
          ) : (
            <FlatList
              data={results}
              extraData={{ addingKey, existingKeys, addedKeys, locale, colors }}
              keyExtractor={(item) => assetKey(item.assetType, item.providerId)}
              contentContainerStyle={styles.listContent}
              ListEmptyComponent={
                hasSearched ? (
                  <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                    {t("noSearchMatches")}
                  </Text>
                ) : (
                  <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                    {t("searchInitialHint")}
                  </Text>
                )
              }
              renderItem={({ item }) => {
                const key = assetKey(item.assetType, item.providerId);
                const alreadyAdded = existingKeys.has(key) || addedKeys.has(key);
                const isAdding = addingKey === key;
                const isStock = item.assetType === "stock";

                return (
                  <View
                    style={[
                      styles.resultRow,
                      {
                        backgroundColor: colors.surfaceBg,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <View style={styles.resultInfo}>
                      <View style={styles.resultTop}>
                        <Text style={[styles.resultSymbol, { color: colors.textPrimary }]}>
                          {item.symbol}
                        </Text>
                        <View
                          style={[
                            styles.badge,
                            {
                              backgroundColor: isStock
                                ? colors.stockBadgeBg
                                : colors.cryptoBadgeBg,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.badgeText,
                              {
                                color: isStock
                                  ? colors.stockBadgeText
                                  : colors.cryptoBadgeText,
                              },
                            ]}
                          >
                            {isStock ? t("stockBadge") : t("cryptoBadge")}
                          </Text>
                        </View>
                        {item.exchangeOrMarket ? (
                          <Text style={[styles.market, { color: colors.textMuted }]}>
                            {item.exchangeOrMarket}
                          </Text>
                        ) : null}
                      </View>
                      <Text
                        style={[styles.resultName, { color: colors.textSecondary }]}
                        numberOfLines={1}
                      >
                        {item.name}
                      </Text>
                      <Text style={[styles.providerId, { color: colors.textMuted }]}>
                        {t("providerIdLabel", { id: item.providerId })}
                      </Text>
                    </View>

                    <Pressable
                      style={({ pressed }) => [
                        styles.addBtn,
                        {
                          backgroundColor: alreadyAdded
                            ? colors.secondaryBtnBg
                            : colors.accent,
                        },
                        (alreadyAdded || isAdding || addingKey !== null) && styles.disabled,
                        pressed && styles.pressed,
                      ]}
                      disabled={alreadyAdded || addingKey !== null}
                      onPress={() => handleAdd(item)}
                    >
                      <Text
                        style={[
                          styles.addBtnText,
                          {
                            color: alreadyAdded
                              ? colors.secondaryBtnText
                              : colors.accentText,
                          },
                        ]}
                      >
                        {alreadyAdded
                          ? t("addedAction")
                          : isAdding
                            ? t("addingAction")
                            : t("addAction")}
                      </Text>
                    </Pressable>
                  </View>
                );
              }}
            />
          )}
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  outer: {
    flex: 1,
  },
  container: {
    flex: 1,
    width: "100%",
    maxWidth: 680,
    alignSelf: "center",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  title: {
    fontSize: 18,
    fontWeight: "700",
  },
  closeText: {
    fontSize: 15,
    fontWeight: "600",
  },
  searchRow: {
    flexDirection: "row",
    padding: 16,
    gap: 8,
    borderBottomWidth: 1,
  },
  inputWrap: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 8,
    paddingRight: 6,
  },
  input: {
    flex: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
  },
  clearBtn: {
    paddingHorizontal: 6,
    paddingVertical: 4,
    borderRadius: 999,
  },
  clearBtnText: {
    fontSize: 14,
    fontWeight: "700",
  },
  searchBtn: {
    paddingHorizontal: 16,
    justifyContent: "center",
    borderRadius: 8,
  },
  searchBtnText: {
    fontWeight: "600",
    fontSize: 14,
  },
  successBanner: {
    marginHorizontal: 16,
    marginTop: 12,
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
  },
  successText: {
    fontSize: 13,
    fontWeight: "600",
  },
  errorBanner: {
    marginHorizontal: 16,
    marginTop: 12,
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
  },
  errorText: {
    fontSize: 13,
    fontWeight: "500",
  },
  warningBanner: {
    marginHorizontal: 16,
    marginTop: 12,
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    gap: 2,
  },
  warningTitle: {
    fontSize: 13,
    fontWeight: "700",
  },
  warningText: {
    fontSize: 12,
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  hint: {
    fontSize: 14,
  },
  listContent: {
    padding: 16,
    gap: 8,
  },
  emptyText: {
    textAlign: "center",
    marginTop: 32,
    fontSize: 14,
  },
  resultRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    gap: 12,
  },
  resultInfo: {
    flex: 1,
    gap: 2,
  },
  resultTop: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 6,
  },
  resultSymbol: {
    fontSize: 16,
    fontWeight: "700",
  },
  badge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: "700",
  },
  market: {
    fontSize: 12,
  },
  resultName: {
    fontSize: 13,
  },
  providerId: {
    fontSize: 11,
  },
  addBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
  },
  addBtnText: {
    fontWeight: "600",
    fontSize: 13,
  },
  disabled: {
    opacity: 0.55,
  },
  pressed: {
    opacity: 0.72,
  },
});
