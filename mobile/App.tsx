import { StatusBar } from "expo-status-bar";
import React, { useEffect, useMemo, useState } from "react";
import { BackHandler, Platform, StyleSheet, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";

import type { WatchlistSummary } from "./src/features/watchlist/business/models";
import { WatchlistDetailScreen } from "./src/features/watchlist/presentation/screens/WatchlistDetailScreen";
import { WatchlistListScreen } from "./src/features/watchlist/presentation/screens/WatchlistListScreen";
import { WatchlistService } from "./src/features/watchlist/service/watchlistService";
import { HttpClient } from "./src/infrastructure/http/client";
import { resolveApiBaseUrl } from "./src/infrastructure/http/config";

export default function App() {
  const [selectedWatchlist, setSelectedWatchlist] = useState<WatchlistSummary | null>(null);

  const service = useMemo(() => {
    const baseUrl = resolveApiBaseUrl(
      process.env.EXPO_PUBLIC_API_BASE_URL,
      Platform.OS,
    );
    return new WatchlistService(new HttpClient(baseUrl));
  }, []);

  useEffect(() => {
    if (Platform.OS !== "android" || selectedWatchlist === null) {
      return;
    }
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      setSelectedWatchlist(null);
      return true;
    });
    return () => subscription.remove();
  }, [selectedWatchlist]);

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.root} edges={["top", "bottom"]}>
        <StatusBar style="dark" />
        <View style={styles.shell}>
          {selectedWatchlist ? (
            <WatchlistDetailScreen
              watchlistId={selectedWatchlist.id}
              initialName={selectedWatchlist.name}
              service={service}
              onBack={() => setSelectedWatchlist(null)}
            />
          ) : (
            <WatchlistListScreen
              service={service}
              onOpenWatchlist={(wl) => setSelectedWatchlist(wl)}
            />
          )}
        </View>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#F1F5F9",
  },
  shell: {
    flex: 1,
    width: "100%",
    maxWidth: 680,
    alignSelf: "center",
    backgroundColor: "#F8FAFC",
  },
});
