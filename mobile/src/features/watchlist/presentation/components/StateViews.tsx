import React from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { useI18n } from "../../../../infrastructure/i18n/I18nContext";
import { useTheme } from "../../../../infrastructure/theme/ThemeContext";
import type { PartialDataBanner as PartialDataBannerModel } from "../../business/models";

export function LoadingState({ label }: { label: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.centeredBox} testID="loading-state">
      <ActivityIndicator size="large" color={colors.accent} />
      <Text style={[styles.loadingText, { color: colors.textSecondary }]}>
        {label}
      </Text>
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
  const { colors } = useTheme();
  const { t } = useI18n();
  return (
    <View
      style={[
        styles.emptyCard,
        { backgroundColor: colors.emptyBg, borderColor: colors.emptyBorder },
      ]}
      testID="empty-state"
    >
      <Text
        style={[
          styles.emptyBadge,
          { color: colors.emptyBadgeText, backgroundColor: colors.emptyBadgeBg },
        ]}
      >
        {t("emptyBadge")}
      </Text>
      <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>
        {title}
      </Text>
      <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
        {subtitle}
      </Text>
      {actionLabel && onAction ? (
        <Pressable
          style={({ pressed }) => [
            styles.primaryButton,
            { backgroundColor: colors.primaryBtnBg },
            pressed && styles.pressed,
          ]}
          onPress={onAction}
        >
          <Text style={[styles.primaryButtonText, { color: colors.primaryBtnText }]}>
            {actionLabel}
          </Text>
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
  const { colors } = useTheme();
  const { t } = useI18n();
  return (
    <View
      style={[
        styles.errorCard,
        { backgroundColor: colors.errorBg, borderColor: colors.errorBorder },
      ]}
      testID="error-state"
    >
      <Text
        style={[
          styles.errorBadge,
          { color: colors.errorBtnText, backgroundColor: colors.errorBtnBg },
        ]}
      >
        {t("errorBadge")}
      </Text>
      <Text style={[styles.errorTitle, { color: colors.errorTitle }]}>
        {title}
      </Text>
      <Text style={[styles.errorMessage, { color: colors.errorText }]}>
        {message}
      </Text>
      <Pressable
        style={({ pressed }) => [
          styles.errorButton,
          { backgroundColor: colors.errorBtnBg },
          pressed && styles.pressed,
        ]}
        onPress={onRetry}
      >
        <Text style={[styles.errorButtonText, { color: colors.errorBtnText }]}>
          {t("retry")}
        </Text>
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
  const { colors } = useTheme();
  const { t } = useI18n();
  const localizedTitle = banner.allUnavailable
    ? t("partialTitleAllUnavailable")
    : t("partialTitleSomeUnavailable");

  return (
    <View
      style={[
        styles.partialBanner,
        {
          backgroundColor: colors.warningBg,
          borderColor: colors.warningBorder,
          borderLeftColor: colors.warningAccent,
        },
      ]}
      testID="partial-data-banner"
    >
      <View style={styles.partialHeader}>
        <Text style={[styles.partialBadge, { color: colors.warningText }]}>
          {t("partialBadge")}
        </Text>
        {onRefresh ? (
          <Pressable onPress={onRefresh} hitSlop={8}>
            <Text style={[styles.partialRefresh, { color: colors.warningTitle }]}>
              {t("refresh")}
            </Text>
          </Pressable>
        ) : null}
      </View>
      <Text style={[styles.partialTitle, { color: colors.warningTitle }]}>
        {localizedTitle}
      </Text>
      {banner.details.map((line, idx) => (
        <Text
          key={`${idx}-${line}`}
          style={[styles.partialDetail, { color: colors.warningText }]}
        >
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
    fontWeight: "500",
  },
  emptyCard: {
    margin: 16,
    padding: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    borderStyle: "dashed",
    alignItems: "center",
    gap: 8,
  },
  emptyBadge: {
    fontSize: 11,
    fontWeight: "700",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    overflow: "hidden",
    letterSpacing: 0.6,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: "700",
    textAlign: "center",
  },
  emptySubtitle: {
    fontSize: 14,
    textAlign: "center",
    marginBottom: 8,
  },
  primaryButton: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 8,
  },
  primaryButtonText: {
    fontWeight: "600",
    fontSize: 14,
  },
  errorCard: {
    margin: 16,
    padding: 20,
    borderRadius: 12,
    borderWidth: 1.5,
    alignItems: "flex-start",
    gap: 8,
  },
  errorBadge: {
    fontSize: 11,
    fontWeight: "700",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    overflow: "hidden",
    letterSpacing: 0.6,
  },
  errorTitle: {
    fontSize: 17,
    fontWeight: "700",
  },
  errorMessage: {
    fontSize: 14,
    marginBottom: 6,
  },
  errorButton: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 8,
  },
  errorButtonText: {
    fontWeight: "600",
    fontSize: 14,
  },
  partialBanner: {
    marginHorizontal: 16,
    marginTop: 12,
    marginBottom: 4,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderLeftWidth: 4,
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
    letterSpacing: 0.5,
  },
  partialRefresh: {
    fontSize: 13,
    fontWeight: "600",
    textDecorationLine: "underline",
  },
  partialTitle: {
    fontSize: 14,
    fontWeight: "700",
  },
  partialDetail: {
    fontSize: 13,
  },
  pressed: {
    opacity: 0.72,
  },
});
