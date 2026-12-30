export type ChangeDirection = "up" | "down" | "flat" | "missing";

export interface FormattedChange {
  text: string;
  direction: ChangeDirection;
}

const USD_STANDARD_FORMATTER = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const UTC_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

function trimTrailingZeros(fixed: string, minDecimals: number): string {
  const dotIdx = fixed.indexOf(".");
  if (dotIdx === -1) {
    return fixed;
  }
  let end = fixed.length;
  const minEnd = dotIdx + 1 + minDecimals;
  while (end > minEnd && fixed[end - 1] === "0") {
    end -= 1;
  }
  return fixed.slice(0, end);
}

export function formatPrice(price: number | null): string {
  if (price === null || !Number.isFinite(price)) {
    return "—";
  }
  if (price === 0) {
    return "$0.00";
  }

  const abs = Math.abs(price);
  if (abs >= 1) {
    return USD_STANDARD_FORMATTER.format(price);
  }

  const sign = price < 0 ? "-" : "";
  if (abs >= 0.01) {
    return `${sign}$${trimTrailingZeros(abs.toFixed(4), 2)}`;
  }

  const exponent = Math.floor(Math.log10(abs));
  const decimals = Math.min(16, Math.max(4, -exponent + 3));
  return `${sign}$${trimTrailingZeros(abs.toFixed(decimals), 2)}`;
}

export function formatDailyChange(percent: number | null): FormattedChange {
  if (percent === null || !Number.isFinite(percent)) {
    return { text: "—", direction: "missing" };
  }
  if (Math.abs(percent) < 0.005) {
    return { text: "0.00%", direction: "flat" };
  }
  if (percent > 0) {
    return { text: `+${percent.toFixed(2)}%`, direction: "up" };
  }
  return { text: `${percent.toFixed(2)}%`, direction: "down" };
}

export function formatPriceTimestamp(iso: string | null): string {
  if (!iso) {
    return "—";
  }
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) {
    return "—";
  }
  const month = UTC_MONTHS[dt.getUTCMonth()];
  const day = dt.getUTCDate();
  const hours = String(dt.getUTCHours()).padStart(2, "0");
  const minutes = String(dt.getUTCMinutes()).padStart(2, "0");
  return `${month} ${day}, ${hours}:${minutes} UTC`;
}
