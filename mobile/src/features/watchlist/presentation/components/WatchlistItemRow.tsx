import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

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

  const changeStyle =
    formattedChange.direction === "up"
      ? styles.changeUp
      : formattedChange.direction === "down"
        ? styles.changeDown
        : styles.changeNeutral;

  return (
    <View style={[styles.card, isDegraded && styles.cardDegraded]}>
      <View style={styles.topRow}>
        <View style={styles.identityCol}>
          <View style={styles.symbolLine}>
            <Text style={styles.symbol}>{item.symbol}</Text>
            <View style={[styles.typeBadge, isStock ? styles.stockBadge : styles.cryptoBadge]}>
              <Text style={[styles.typeBadgeText, isStock ? styles.stockText : styles.cryptoText]}>
                {isStock ? "STOCK" : "CRYPTO"}
              </Text>
            </View>
            {item.exchangeOrMarket ? (
              <Text style={styles.marketText} numberOfLines={1}>
                {item.exchangeOrMarket}
              </Text>
            ) : null}
          </View>
          <Text style={styles.name} numberOfLines={1}>
            {item.name}
          </Text>
        </View>

        <View style={styles.priceCol}>
          <Text style={styles.price} numberOfLines={1}>
            {formattedPrice}
          </Text>
          <Text style={[styles.change, changeStyle]}>{formattedChange.text}</Text>
        </View>
      </View>

      <View style={styles.datesRow}>
        <Text style={styles.dateText}>
          Latest: {formatPriceTimestamp(item.latestPriceAt)}
        </Text>
        <Text style={styles.dateText}>
          Prev: {prevSummary}
        </Text>
      </View>

      {isDegraded ? (
        <View style={styles.warningBox}>
          <Text style={styles.warningText}>
            {item.priceStatus === "partial" ? "Partial: " : "Unavailable: "}
            {item.errorReason ?? "Price data missing"}
          </Text>
        </View>
      ) : null}

      <View style={styles.actionsRow}>
        <View style={styles.reorderGroup}>
          <Pressable
            style={({ pressed }) => [
              styles.smallBtn,
              (!canReorder || isFirst || isBusy) && styles.smallBtnDisabled,
              pressed && styles.pressed,
            ]}
            disabled={!canReorder || isFirst || isBusy}
            onPress={onMoveUp}
            accessibilityLabel={`Move ${item.symbol} up`}
          >
            <Text style={styles.smallBtnText}>↑ Up</Text>
          </Pressable>
          <Pressable
            style={({ pressed }) => [
              styles.smallBtn,
              (!canReorder || isLast || isBusy) && styles.smallBtnDisabled,
              pressed && styles.pressed,
            ]}
            disabled={!canReorder || isLast || isBusy}
            onPress={onMoveDown}
            accessibilityLabel={`Move ${item.symbol} down`}
          >
            <Text style={styles.smallBtnText}>↓ Down</Text>
          </Pressable>
        </View>

        {confirmingRemove ? (
          <View style={styles.confirmGroup}>
            <Pressable
              style={({ pressed }) => [
                styles.smallBtn,
                isBusy && styles.smallBtnDisabled,
                pressed && styles.pressed,
              ]}
              disabled={isBusy}
              onPress={onCancelRemove}
              accessibilityLabel={`Cancel removing ${item.symbol}`}
            >
              <Text style={styles.smallBtnText}>Cancel</Text>
            </Pressable>
            <Pressable
              style={({ pressed }) => [
                styles.confirmRemoveBtn,
                isBusy && styles.smallBtnDisabled,
                pressed && styles.pressed,
              ]}
              disabled={isBusy}
              onPress={onConfirmRemove}
              accessibilityLabel={`Confirm removing ${item.symbol}`}
            >
              <Text style={styles.confirmRemoveBtnText}>Confirm</Text>
            </Pressable>
          </View>
        ) : (
          <Pressable
            style={({ pressed }) => [
              styles.removeBtn,
              isBusy && styles.smallBtnDisabled,
              pressed && styles.pressed,
            ]}
            disabled={isBusy}
            onPress={onRequestRemove}
            accessibilityLabel={`Remove ${item.symbol}`}
          >
            <Text style={styles.removeBtnText}>Remove</Text>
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
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    gap: 8,
  },
  cardDegraded: {
    borderColor: "#F59E0B",
    backgroundColor: "#FFFDF7",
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
    color: "#0F172A",
  },
  typeBadge: {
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
  typeBadgeText: {
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.4,
  },
  stockText: {
    color: "#1D4ED8",
  },
  cryptoText: {
    color: "#6D28D9",
  },
  marketText: {
    fontSize: 12,
    color: "#64748B",
  },
  name: {
    fontSize: 13,
    color: "#475569",
  },
  priceCol: {
    alignItems: "flex-end",
    gap: 3,
  },
  price: {
    fontSize: 16,
    fontWeight: "700",
    color: "#0F172A",
  },
  change: {
    fontSize: 13,
    fontWeight: "700",
  },
  changeUp: {
    color: "#15803D",
  },
  changeDown: {
    color: "#B91C1C",
  },
  changeNeutral: {
    color: "#64748B",
  },
  datesRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: 8,
  },
  dateText: {
    fontSize: 11,
    color: "#64748B",
  },
  warningBox: {
    backgroundColor: "#FEF3C7",
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  warningText: {
    fontSize: 12,
    color: "#92400E",
    fontWeight: "500",
  },
  actionsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: "#F1F5F9",
  },
  reorderGroup: {
    flexDirection: "row",
    gap: 8,
  },
  smallBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
    backgroundColor: "#F1F5F9",
  },
  smallBtnDisabled: {
    opacity: 0.4,
  },
  smallBtnText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#334155",
  },
  removeBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
    backgroundColor: "#FEE2E2",
  },
  removeBtnText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#B91C1C",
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
    backgroundColor: "#DC2626",
  },
  confirmRemoveBtnText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#FFFFFF",
  },
  pressed: {
    opacity: 0.72,
  },
});
