import React from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useI18n } from "../../../../infrastructure/i18n/I18nContext";
import type { Locale } from "../../../../infrastructure/i18n/translations";
import { useTheme } from "../../../../infrastructure/theme/ThemeContext";
import type { ThemeMode } from "../../../../infrastructure/theme/theme";

interface SettingsModalProps {
  visible: boolean;
  onClose: () => void;
}

export function SettingsModal({ visible, onClose }: SettingsModalProps) {
  const { mode, colors, setMode } = useTheme();
  const { locale, setLocale, t } = useI18n();

  const themeOptions: Array<{ value: ThemeMode; label: string }> = [
    { value: "light", label: `☀ ${t("themeLight")}` },
    { value: "dark", label: `☾ ${t("themeDark")}` },
  ];

  const localeOptions: Array<{ value: Locale; label: string }> = [
    { value: "en", label: `EN · ${t("langEn")}` },
    { value: "id", label: `ID · ${t("langId")}` },
  ];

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
              {t("settingsTitle")}
            </Text>
            <Pressable
              style={({ pressed }) => [pressed && styles.pressed]}
              onPress={onClose}
              hitSlop={8}
            >
              <Text style={[styles.doneText, { color: colors.accent }]}>
                {t("done")}
              </Text>
            </Pressable>
          </View>

          <View style={styles.content}>
            <View
              style={[
                styles.sectionCard,
                {
                  backgroundColor: colors.surfaceBg,
                  borderColor: colors.border,
                },
              ]}
            >
              <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
                {t("settingsAppearance")}
              </Text>
              <Text style={[styles.sectionHint, { color: colors.textMuted }]}>
                {t("settingsThemeHint")}
              </Text>
              <View style={styles.optionRow}>
                {themeOptions.map((opt) => {
                  const active = mode === opt.value;
                  return (
                    <Pressable
                      key={opt.value}
                      style={({ pressed }) => [
                        styles.optionPill,
                        {
                          backgroundColor: active
                            ? colors.accent
                            : colors.secondaryBtnBg,
                        },
                        pressed && styles.pressed,
                      ]}
                      onPress={() => setMode(opt.value)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                    >
                      <Text
                        style={[
                          styles.optionText,
                          {
                            color: active
                              ? colors.accentText
                              : colors.secondaryBtnText,
                          },
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View
              style={[
                styles.sectionCard,
                {
                  backgroundColor: colors.surfaceBg,
                  borderColor: colors.border,
                },
              ]}
            >
              <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
                {t("settingsLanguage")}
              </Text>
              <Text style={[styles.sectionHint, { color: colors.textMuted }]}>
                {t("settingsLanguageHint")}
              </Text>
              <View style={styles.optionRow}>
                {localeOptions.map((opt) => {
                  const active = locale === opt.value;
                  return (
                    <Pressable
                      key={opt.value}
                      style={({ pressed }) => [
                        styles.optionPill,
                        {
                          backgroundColor: active
                            ? colors.accent
                            : colors.secondaryBtnBg,
                        },
                        pressed && styles.pressed,
                      ]}
                      onPress={() => setLocale(opt.value)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                    >
                      <Text
                        style={[
                          styles.optionText,
                          {
                            color: active
                              ? colors.accentText
                              : colors.secondaryBtnText,
                          },
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </View>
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
  doneText: {
    fontSize: 15,
    fontWeight: "600",
  },
  content: {
    padding: 16,
    gap: 14,
  },
  sectionCard: {
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    gap: 8,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "700",
  },
  sectionHint: {
    fontSize: 13,
    marginBottom: 4,
  },
  optionRow: {
    flexDirection: "row",
    gap: 10,
  },
  optionPill: {
    flex: 1,
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderRadius: 8,
    alignItems: "center",
  },
  optionText: {
    fontSize: 14,
    fontWeight: "600",
  },
  pressed: {
    opacity: 0.72,
  },
});
