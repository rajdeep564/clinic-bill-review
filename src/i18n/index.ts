import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import en from "./en.json";
import gu from "./gu.json";

const preference = "clinic.language";

function initialLanguage() {
  try {
    return localStorage.getItem(preference) === "gu" ? "gu" : "en";
  } catch {
    return "en";
  }
}

i18n.on("languageChanged", (language) => {
  document.documentElement.lang = language;
  document.title = i18n.t("app.name");
  try {
    localStorage.setItem(preference, language);
  } catch {
    // The switch still works when the browser blocks storage.
  }
});

// Apply digit shaping after i18next has used the numeric count for plural selection.
i18n.use({
  type: "postProcessor",
  name: "nativeDigits",
  process: (text: string) => i18n.language === "gu" ? guDigits(text) : text,
});

void i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, gu: { translation: gu } },
  lng: initialLanguage(),
  fallbackLng: "en",
  interpolation: { escapeValue: false },
  postProcess: "nativeDigits",
});

function guDigits(value: string) {
  return value.replace(/[0-9]/g, (digit) => "૦૧૨૩૪૫૬૭૮૯"[Number(digit)]);
}

// Keep identifiers and server values unchanged outside the display layer.
export function displayNumber(value: string | number) {
  if (i18n.language !== "gu") return String(value);
  return guDigits(String(value).replace(/^B-/, "બી-").replace(/^R-/, "આર-"));
}

const labels: Record<string, string> = gu.data.labels;
export function localize(value: string) {
  return i18n.language === "gu" && Object.hasOwn(labels, value) ? labels[value] : value;
}

export default i18n;
