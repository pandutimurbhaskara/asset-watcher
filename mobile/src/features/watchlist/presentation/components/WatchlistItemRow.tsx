import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { useI18n } from "../../../../infrastructure/i18n/I18nContext";
import { useTheme } from "../../../../infrastructure/theme/ThemeContext";
import {
  formatDailyChange,
  formatPrice,
  formatPriceTimestamp,
} from "../../business/formatters";
import type { WatchlistItem } from "../../business/models";

interface WatchlistItemRowProps {
  item: WatchlistItem;
  canReorder: boolean;
  isFirst: boolean;
  isLast: boolean;
  isBusy: boolean;
  confirmingRemove: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onRequestRemove: () => void;
  onCancelRemove: () => void;
  onConfirmRemove: () => void;
}

export function WatchlistItemRow({
  item,
  canReorder,
  isFirst,
  isLast,
  isBusy,
  confirmingRemove,
  onMoveUp,
  onMoveDown,
  onRequestRemove,
  onCancelRemove,
  onConfirmRemove,
}: WatchlistItemRowProps) {
  const { colors } = useTheme();
  const { t } = useI18n();

  const formattedPrice = formatPrice(item.latestPrice);
  const formattedPrevPrice = formatPrice(item.previousPrice);
  const formattedPrevAt = formatPriceTimestamp(item.previousPriceAt);
  const prevSummary =
    item.previousPrice === null && item.previousPriceAt === null
      ? "—"
      : `${formattedPrevPrice} (${formattedPrevAt})`;
  const formattedChange = formatDailyChange(item.dailyChangePercent);
  const isStock = item.assetType === "stock";
  const isDegraded = item.priceStatus !== "ok";

  const changeColor =
    formattedChange.direction === "up"
      ? colors.changeUp
      : formattedChange.direction === "down"
        ? colors.changeDown
        : colors.changeNeutral;

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: isDegraded ? colors.warningCardBg : colors.surfaceBg,
          borderColor: isDegraded ? colors.warningBorder : colors.border,
        },
      ]}
    >
      <View style={styles.topRow}>
        <View style={styles.identityCol}>
          <View style={styles.symbolLine}>
            <Text style={[styles.symbol, { color: colors.textPrimary }]}>
              {item.symbol}
            </Text>
            <View
              style={[
                styles.typeBadge,
                {
                  backgroundColor: isStock
                    ? colors.stockBadgeBg
                    : colors.cryptoBadgeBg,
                },
              ]}
            >
              <Text
                style={[
                  styles.typeBadgeText,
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
              <Text
                style={[styles.marketText, { color: colors.textMuted }]}
                numberOfLines={1}
              >
                {item.exchangeOrMarket}
              </Text>
            ) : null}
          </View>
          <Text style={[styles.name, { color: colors.textSecondary }]} numberOfLines={1}>
            {item.name}
          </Text>
        </View>

        <View style={styles.priceCol}>
          <Text style={[styles.price, { color: colors.textPrimary }]} numberOfLines={1}>
            {formattedPrice}
          </Text>
          <Text style={[styles.change, { color: changeColor }]}>
            {formattedChange.text}
          </Text>
        </View>
      </View>

      <View style={styles.datesRow}>
        <Text style={[styles.dateText, { color: colors.textMuted }]}>
          {t("latestLabel")}: {formatPriceTimestamp(item.latestPriceAt)}
        </Text>
        <Text style={[styles.dateText, { color: colors.textMuted }]}>
          {t("prevLabel")}: {prevSummary}
        </Text>
      </View>

      {isDegraded ? (
        <View style={[styles.warningBox, { backgroundColor: colors.warningInlineBg }]}>
          <Text style={[styles.warningText, { color: colors.warningText }]}>
            {item.priceStatus === "partial"
              ? `${t("partialPrefix")}: `
              : `${t("unavailablePrefix")}: `}
            {item.errorReason ?? t("priceDataMissing")}
          </Text>
        </View>
      ) : null}

      <View style={[styles.actionsRow, { borderTopColor: colors.divider }]}>
        <View style={styles.reorderGroup}>
          <Pressable
            style={({ pressed }) => [
              styles.smallBtn,
              { backgroundColor: colors.secondaryBtnBg },
              (!canReorder || isFirst || isBusy) && styles.smallBtnDisabled,
              pressed && styles.pressed,
            ]}
            disabled={!canReorder || isFirst || isBusy}
            onPress={onMoveUp}
            accessibilityLabel={`Move ${item.symbol} up`}
          >
            <Text style={[styles.smallBtnText, { color: colors.secondaryBtnText }]}>
              {t("up")}
            </Text>
          </Pressable>
          <Pressable
            style={({ pressed }) => [
              styles.smallBtn,
              { backgroundColor: colors.secondaryBtnBg },
              (!canReorder || isLast || isBusy) && styles.smallBtnDisabled,
              pressed && styles.pressed,
            ]}
            disabled={!canReorder || isLast || isBusy}
            onPress={onMoveDown}
            accessibilityLabel={`Move ${item.symbol} down`}
          >
            <Text style={[styles.smallBtnText, { color: colors.secondaryBtnText }]}>
              {t("down")}
            </Text>
          </Pressable>
        </View>

        {confirmingRemove ? (
          <View style={styles.confirmGroup}>
            <Pressable
              style={({ pressed }) => [
                styles.smallBtn,
                { backgroundColor: colors.secondaryBtnBg },
                isBusy && styles.smallBtnDisabled,
                pressed && styles.pressed,
              ]}
              disabled={isBusy}
              onPress={onCancelRemove}
              accessibilityLabel={`Cancel removing ${item.symbol}`}
            >
              <Text style={[styles.smallBtnText, { color: colors.secondaryBtnText }]}>
                {t("cancel")}
              </Text>
            </Pressable>
            <Pressable
              style={({ pressed }) => [
                styles.confirmRemoveBtn,
                { backgroundColor: colors.errorBtnBg },
                isBusy && styles.smallBtnDisabled,
                pressed && styles.pressed,
              ]}
              disabled={isBusy}
              onPress={onConfirmRemove}
              accessibilityLabel={`Confirm removing ${item.symbol}`}
            >
              <Text style={[styles.confirmRemoveBtnText, { color: colors.errorBtnText }]}>
                {t("confirm")}
              </Text>
            </Pressable>
          </View>
        ) : (
          <Pressable
            style={({ pressed }) => [
              styles.removeBtn,
              { backgroundColor: colors.dangerSoftBg },
              isBusy && styles.smallBtnDisabled,
              pressed && styles.pressed,
            ]}
            disabled={isBusy}
            onPress={onRequestRemove}
            accessibilityLabel={`Remove ${item.symbol}`}
          >
            <Text style={[styles.removeBtnText, { color: colors.dangerSoftText }]}>
              {t("remove")}
            </Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 16,
    marginVertical: 6,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    gap: 8,
  },
  topRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 12,
  },
  identityCol: {
    flex: 1,
    gap: 3,
  },
  symbolLine: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 6,
  },
  symbol: {
    fontSize: 17,
    fontWeight: "700",
  },
  typeBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  typeBadgeText: {
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.4,
  },
  marketText: {
    fontSize: 12,
  },
  name: {
    fontSize: 13,
  },
  priceCol: {
    alignItems: "flex-end",
    gap: 3,
  },
  price: {
    fontSize: 16,
    fontWeight: "700",
  },
  change: {
    fontSize: 13,
    fontWeight: "700",
  },
  datesRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: 8,
  },
  dateText: {
    fontSize: 11,
  },
  warningBox: {
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  warningText: {
    fontSize: 12,
    fontWeight: "500",
  },
  actionsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: 6,
    borderTopWidth: 1,
  },
  reorderGroup: {
    flexDirection: "row",
    gap: 8,
  },
  smallBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
  },
  smallBtnDisabled: {
    opacity: 0.4,
  },
  smallBtnText: {
    fontSize: 12,
    fontWeight: "600",
  },
  removeBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
  },
  removeBtnText: {
    fontSize: 12,
    fontWeight: "600",
  },
  confirmGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  confirmRemoveBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
  },
  confirmRemoveBtnText: {
    fontSize: 12,
    fontWeight: "600",
  },
  pressed: {
    opacity: 0.72,
  },
});
