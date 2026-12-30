import React from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

import type { PartialDataBanner as PartialDataBannerModel } from "../../business/models";

export function LoadingState({ label }: { label: string }) {
  return (
    <View style={styles.centeredBox} testID="loading-state">
      <ActivityIndicator size="large" color="#1D4ED8" />
      <Text style={styles.loadingText}>{label}</Text>
    </View>
  );
}

export function EmptyState({
  title,
  subtitle,
  actionLabel,
  onAction,
}: {
  title: string;
  subtitle: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <View style={styles.emptyCard} testID="empty-state">
      <Text style={styles.emptyBadge}>EMPTY</Text>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptySubtitle}>{subtitle}</Text>
      {actionLabel && onAction ? (
        <Pressable
          style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
          onPress={onAction}
        >
          <Text style={styles.primaryButtonText}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function ErrorState({
  title,
  message,
  onRetry,
}: {
  title: string;
  message: string;
  onRetry: () => void;
}) {
  return (
    <View style={styles.errorCard} testID="error-state">
      <Text style={styles.errorBadge}>ERROR</Text>
      <Text style={styles.errorTitle}>{title}</Text>
      <Text style={styles.errorMessage}>{message}</Text>
      <Pressable
        style={({ pressed }) => [styles.errorButton, pressed && styles.pressed]}
        onPress={onRetry}
      >
        <Text style={styles.errorButtonText}>Retry</Text>
      </Pressable>
    </View>
  );
}

export function PartialDataBanner({
  banner,
  onRefresh,
}: {
  banner: PartialDataBannerModel;
  onRefresh?: () => void;
}) {
  return (
    <View style={styles.partialBanner} testID="partial-data-banner">
      <View style={styles.partialHeader}>
        <Text style={styles.partialBadge}>PARTIAL DATA</Text>
        {onRefresh ? (
          <Pressable onPress={onRefresh} hitSlop={8}>
            <Text style={styles.partialRefresh}>Refresh</Text>
          </Pressable>
        ) : null}
      </View>
      <Text style={styles.partialTitle}>{banner.title}</Text>
      {banner.details.map((line, idx) => (
        <Text key={`${idx}-${line}`} style={styles.partialDetail}>
          • {line}
        </Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  centeredBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 32,
    gap: 12,
  },
  loadingText: {
    fontSize: 15,
    color: "#334155",
    fontWeight: "500",
  },
  emptyCard: {
    margin: 16,
    padding: 24,
    borderRadius: 12,
    backgroundColor: "#F8FAFC",
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: "#CBD5E1",
    alignItems: "center",
    gap: 8,
  },
  emptyBadge: {
    fontSize: 11,
    fontWeight: "700",
    color: "#475569",
    backgroundColor: "#E2E8F0",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    overflow: "hidden",
    letterSpacing: 0.6,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: "700",
    color: "#0F172A",
    textAlign: "center",
  },
  emptySubtitle: {
    fontSize: 14,
    color: "#475569",
    textAlign: "center",
    marginBottom: 8,
  },
  primaryButton: {
    backgroundColor: "#0F172A",
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 8,
  },
  primaryButtonText: {
    color: "#FFFFFF",
    fontWeight: "600",
    fontSize: 14,
  },
  errorCard: {
    margin: 16,
    padding: 20,
    borderRadius: 12,
    backgroundColor: "#FEF2F2",
    borderWidth: 1.5,
    borderColor: "#DC2626",
    alignItems: "flex-start",
    gap: 8,
  },
  errorBadge: {
    fontSize: 11,
    fontWeight: "700",
    color: "#FFFFFF",
    backgroundColor: "#DC2626",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    overflow: "hidden",
    letterSpacing: 0.6,
  },
  errorTitle: {
    fontSize: 17,
    fontWeight: "700",
    color: "#991B1B",
  },
  errorMessage: {
    fontSize: 14,
    color: "#7F1D1D",
    marginBottom: 6,
  },
  errorButton: {
    backgroundColor: "#DC2626",
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 8,
  },
  errorButtonText: {
    color: "#FFFFFF",
    fontWeight: "600",
    fontSize: 14,
  },
  partialBanner: {
    marginHorizontal: 16,
    marginTop: 12,
    marginBottom: 4,
    padding: 12,
    borderRadius: 10,
    backgroundColor: "#FFFBEB",
    borderWidth: 1,
    borderColor: "#F59E0B",
    borderLeftWidth: 4,
    borderLeftColor: "#D97706",
    gap: 4,
  },
  partialHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  partialBadge: {
    fontSize: 11,
    fontWeight: "700",
    color: "#92400E",
    letterSpacing: 0.5,
  },
  partialRefresh: {
    fontSize: 13,
    fontWeight: "600",
    color: "#B45309",
    textDecorationLine: "underline",
  },
  partialTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: "#78350F",
  },
  partialDetail: {
    fontSize: 13,
    color: "#92400E",
  },
  pressed: {
    opacity: 0.72,
  },
});
