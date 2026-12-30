import { StatusBar } from "expo-status-bar";
import React, { useEffect, useMemo, useState } from "react";
import { BackHandler, Platform, StyleSheet, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";

import type { WatchlistSummary } from "./src/features/watchlist/business/models";
import { SettingsModal } from "./src/features/watchlist/presentation/components/SettingsModal";
import { WatchlistDetailScreen } from "./src/features/watchlist/presentation/screens/WatchlistDetailScreen";
import { WatchlistListScreen } from "./src/features/watchlist/presentation/screens/WatchlistListScreen";
import { WatchlistService } from "./src/features/watchlist/service/watchlistService";
import { HttpClient } from "./src/infrastructure/http/client";
import { resolveApiBaseUrl } from "./src/infrastructure/http/config";
import { I18nProvider } from "./src/infrastructure/i18n/I18nContext";
import { ThemeProvider, useTheme } from "./src/infrastructure/theme/ThemeContext";

function AppShell() {
  const { mode, colors } = useTheme();
  const [selectedWatchlist, setSelectedWatchlist] = useState<WatchlistSummary | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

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
      if (settingsOpen) {
        setSettingsOpen(false);
        return true;
      }
      setSelectedWatchlist(null);
      return true;
    });
    return () => subscription.remove();
  }, [selectedWatchlist, settingsOpen]);

  return (
    <SafeAreaView
      style={[styles.root, { backgroundColor: colors.outerBg }]}
      edges={["top", "bottom"]}
    >
      <StatusBar style={mode === "dark" ? "light" : "dark"} />
      <View style={[styles.shell, { backgroundColor: colors.screenBg }]}>
        {selectedWatchlist ? (
          <WatchlistDetailScreen
            watchlistId={selectedWatchlist.id}
            initialName={selectedWatchlist.name}
            service={service}
            onBack={() => setSelectedWatchlist(null)}
            onOpenSettings={() => setSettingsOpen(true)}
          />
        ) : (
          <WatchlistListScreen
            service={service}
            onOpenWatchlist={(wl) => setSelectedWatchlist(wl)}
            onOpenSettings={() => setSettingsOpen(true)}
          />
        )}
      </View>
      <SettingsModal visible={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <I18nProvider>
          <AppShell />
        </I18nProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  shell: {
    flex: 1,
    width: "100%",
    maxWidth: 680,
    alignSelf: "center",
  },
});
