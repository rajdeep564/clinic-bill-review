import { Icon } from "./components/Icon";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { NavLink, Navigate, Route, Routes, useLocation } from "react-router";
import { BillsPage, initialBillsView, type BillsView } from "./features/bills/BillsPage";
import { RulesPage } from "./features/rules/RulesPage";

export function App() {
  const { t, i18n } = useTranslation();
  // Keep "?mock=..." in the address when moving between screens.
  const { search } = useLocation();
  // Held here so the queue's tab, search, filter and selection survive a visit to Rules.
  const [billsView, setBillsView] = useState<BillsView>(initialBillsView);

  return (
    <>
      <header>
        <div className="header">
          <span className="header__name">{t("app.name")}</span>
          <nav className="nav" aria-label={t("nav.label")}>
            <NavLink to={{ pathname: "/", search }} end>
              {t("nav.bills")}
            </NavLink>
            <NavLink to={{ pathname: "/rules", search }}>{t("nav.rules")}</NavLink>
          </nav>
          <label className="language">
            <Icon name="globe" />
            <select aria-label={t("app.language")} value={i18n.language}
              onChange={(event) => i18n.changeLanguage(event.target.value)}>
              <option value="en">{t("app.english")}</option>
              <option value="gu" lang="gu">ગુજરાતી</option>
            </select>
            <Icon name="chevron" />
          </label>
        </div>
      </header>

      {/* tabIndex lets a closed dialog hand focus back to the page when its button is gone. */}
      <main className="page" tabIndex={-1}>
        <Routes>
          <Route path="/" element={<BillsPage view={billsView} onViewChange={setBillsView} />} />
          <Route path="/rules" element={<RulesPage />} />
          <Route path="*" element={<Navigate to={{ pathname: "/", search }} replace />} />
        </Routes>
      </main>
    </>
  );
}
