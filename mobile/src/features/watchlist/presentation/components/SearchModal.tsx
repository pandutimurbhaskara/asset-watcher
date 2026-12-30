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
      setErrorMsg("Enter a ticker or name (e.g. BRK.B, ETH, Apple).");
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
      setErrorMsg(describeError(err, "Search failed. Please try again."));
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
        setLastAddedMessage(`Added ${item.symbol} (${item.assetType})`);
      }
    } catch (err) {
      if (sessionId === sessionIdRef.current) {
        setErrorMsg(describeError(err, `Could not add ${item.symbol}.`));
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
      <SafeAreaView style={styles.outer}>
        <View style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.title}>Search & Add Assets</Text>
          <Pressable
            style={({ pressed }) => [pressed && styles.pressed]}
            onPress={onClose}
            hitSlop={8}
          >
            <Text style={styles.closeText}>
              {addedKeys.size > 0 ? `Done (${addedKeys.size})` : "Done"}
            </Text>
          </Pressable>
        </View>

        <View style={styles.searchRow}>
          <View style={styles.inputWrap}>
            <TextInput
              style={styles.input}
              value={query}
              onChangeText={setQuery}
              placeholder="Try BRK.B, ETH, AAPL, bitcoin..."
              placeholderTextColor="#94A3B8"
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
                <Text style={styles.clearBtnText}>✕</Text>
              </Pressable>
            ) : null}
          </View>
          <Pressable
            style={({ pressed }) => [
              styles.searchBtn,
              searching && styles.disabled,
              pressed && styles.pressed,
            ]}
            disabled={searching}
            onPress={handleSearch}
          >
            <Text style={styles.searchBtnText}>Search</Text>
          </Pressable>
        </View>

        {lastAddedMessage ? (
          <View style={styles.successBanner}>
            <Text style={styles.successText}>{lastAddedMessage}</Text>
          </View>
        ) : null}

        {errorMsg ? (
          <View style={styles.errorBanner}>
            <Text style={styles.errorText}>{errorMsg}</Text>
          </View>
        ) : null}

        {providerWarnings.length > 0 ? (
          <View style={styles.warningBanner}>
            <Text style={styles.warningTitle}>Partial search results</Text>
            {providerWarnings.map((w, idx) => (
              <Text key={`${idx}-${w}`} style={styles.warningText}>
                • {w}
              </Text>
            ))}
          </View>
        ) : null}

        {searching ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color="#1D4ED8" />
            <Text style={styles.hint}>Searching stocks & crypto...</Text>
          </View>
        ) : (
          <FlatList
            data={results}
            extraData={{ addingKey, existingKeys, addedKeys }}
            keyExtractor={(item) => assetKey(item.assetType, item.providerId)}
            contentContainerStyle={styles.listContent}
            ListEmptyComponent={
              hasSearched ? (
                <Text style={styles.emptyText}>No matching stocks or crypto found.</Text>
              ) : (
                <Text style={styles.emptyText}>
                  Search by ticker or name to add stocks or crypto.
                </Text>
              )
            }
            renderItem={({ item }) => {
              const key = assetKey(item.assetType, item.providerId);
              const alreadyAdded = existingKeys.has(key) || addedKeys.has(key);
              const isAdding = addingKey === key;
              const isStock = item.assetType === "stock";

              return (
                <View style={styles.resultRow}>
                  <View style={styles.resultInfo}>
                    <View style={styles.resultTop}>
                      <Text style={styles.resultSymbol}>{item.symbol}</Text>
                      <View
                        style={[
                          styles.badge,
                          isStock ? styles.stockBadge : styles.cryptoBadge,
                        ]}
                      >
                        <Text
                          style={[
                            styles.badgeText,
                            isStock ? styles.stockText : styles.cryptoText,
                          ]}
                        >
                          {isStock ? "STOCK" : "CRYPTO"}
                        </Text>
                      </View>
                      {item.exchangeOrMarket ? (
                        <Text style={styles.market}>{item.exchangeOrMarket}</Text>
                      ) : null}
                    </View>
                    <Text style={styles.resultName} numberOfLines={1}>
                      {item.name}
                    </Text>
                    <Text style={styles.providerId}>ID: {item.providerId}</Text>
                  </View>

                  <Pressable
                    style={({ pressed }) => [
                      styles.addBtn,
                      alreadyAdded && styles.addedBtn,
                      (alreadyAdded || isAdding || addingKey !== null) && styles.disabled,
                      pressed && styles.pressed,
                    ]}
                    disabled={alreadyAdded || addingKey !== null}
                    onPress={() => handleAdd(item)}
                  >
                    <Text style={[styles.addBtnText, alreadyAdded && styles.addedBtnText]}>
                      {alreadyAdded ? "Added" : isAdding ? "Adding..." : "Add"}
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
    backgroundColor: "#F1F5F9",
  },
  container: {
    flex: 1,
    width: "100%",
    maxWidth: 680,
    alignSelf: "center",
    backgroundColor: "#F8FAFC",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: "#E2E8F0",
  },
  title: {
    fontSize: 18,
    fontWeight: "700",
    color: "#0F172A",
  },
  closeText: {
    fontSize: 15,
    fontWeight: "600",
    color: "#1D4ED8",
  },
  searchRow: {
    flexDirection: "row",
    padding: 16,
    gap: 8,
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: "#E2E8F0",
  },
  inputWrap: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 8,
    backgroundColor: "#FFFFFF",
    paddingRight: 6,
  },
  input: {
    flex: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: "#0F172A",
  },
  clearBtn: {
    paddingHorizontal: 6,
    paddingVertical: 4,
    borderRadius: 999,
  },
  clearBtnText: {
    fontSize: 14,
    color: "#64748B",
    fontWeight: "700",
  },
  searchBtn: {
    backgroundColor: "#0F172A",
    paddingHorizontal: 16,
    justifyContent: "center",
    borderRadius: 8,
  },
  searchBtnText: {
    color: "#FFFFFF",
    fontWeight: "600",
    fontSize: 14,
  },
  successBanner: {
    marginHorizontal: 16,
    marginTop: 12,
    padding: 10,
    borderRadius: 8,
    backgroundColor: "#ECFDF5",
    borderWidth: 1,
    borderColor: "#10B981",
  },
  successText: {
    color: "#065F46",
    fontSize: 13,
    fontWeight: "600",
  },
  errorBanner: {
    marginHorizontal: 16,
    marginTop: 12,
    padding: 10,
    borderRadius: 8,
    backgroundColor: "#FEF2F2",
    borderWidth: 1,
    borderColor: "#DC2626",
  },
  errorText: {
    color: "#991B1B",
    fontSize: 13,
    fontWeight: "500",
  },
  warningBanner: {
    marginHorizontal: 16,
    marginTop: 12,
    padding: 10,
    borderRadius: 8,
    backgroundColor: "#FFFBEB",
    borderWidth: 1,
    borderColor: "#F59E0B",
    gap: 2,
  },
  warningTitle: {
    fontSize: 13,
    fontWeight: "700",
    color: "#92400E",
  },
  warningText: {
    fontSize: 12,
    color: "#92400E",
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  hint: {
    color: "#475569",
    fontSize: 14,
  },
  listContent: {
    padding: 16,
    gap: 8,
  },
  emptyText: {
    textAlign: "center",
    color: "#64748B",
    marginTop: 32,
    fontSize: 14,
  },
  resultRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 12,
    borderRadius: 10,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2E8F0",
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
    color: "#0F172A",
  },
  badge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  stockBadge: {
    backgroundColor: "#DBEAFE",
  },
  cryptoBadge: {
    backgroundColor: "#EDE9FE",
  },
  badgeText: {
    fontSize: 10,
    fontWeight: "700",
  },
  stockText: {
    color: "#1D4ED8",
  },
  cryptoText: {
    color: "#6D28D9",
  },
  market: {
    fontSize: 12,
    color: "#64748B",
  },
  resultName: {
    fontSize: 13,
    color: "#334155",
  },
  providerId: {
    fontSize: 11,
    color: "#94A3B8",
  },
  addBtn: {
    backgroundColor: "#1D4ED8",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
  },
  addedBtn: {
    backgroundColor: "#E2E8F0",
  },
  addBtnText: {
    color: "#FFFFFF",
    fontWeight: "600",
    fontSize: 13,
  },
  addedBtnText: {
    color: "#475569",
  },
  disabled: {
    opacity: 0.55,
  },
  pressed: {
    opacity: 0.72,
  },
});
