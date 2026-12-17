/** Money, dates and percentages go through Intl, so their format follows the language. */
import { useMemo } from "react";
import { useTranslation } from "react-i18next";

/** "YYYY-MM-DD" as a local date. new Date("YYYY-MM-DD") would read it as UTC. */
function parseDay(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((parseDay(toIso).getTime() - parseDay(fromIso).getTime()) / 86_400_000);
}

export function useFormat() {
  const { i18n } = useTranslation();
  const locale = i18n.language === "gu" ? "gu-IN-u-nu-gujr" : "en-IN";

  return useMemo(() => {
    const money = new Intl.NumberFormat(locale, {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 0,
    });
    const percent = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 0 });
    const day = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short" });
    return {
      money: (rupees: number) => money.format(rupees),
      percent: (fraction: number) => percent.format(fraction),
      date: (iso: string) => day.format(parseDay(iso)),
      today: () => day.format(new Date()),
    };
  }, [locale]);
}
