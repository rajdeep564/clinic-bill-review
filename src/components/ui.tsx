import { Icon } from "./Icon";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { SaveFailure } from "../state/store";

export function Loading({ label, rules = false }: { label: string; rules?: boolean }) {
  const rows = [1, 2, 3, 4].map((key) => (
    <div key={key} className="placeholder"><span /><span /><span /></div>
  ));

  return (
    <div role="status">
      <span className="visually-hidden">{label}</span>
      {rules ? (
        <div aria-hidden="true" className="list skeleton">{rows}</div>
      ) : (
        <div aria-hidden="true" className="workspace skeleton">
          <div className="queue">{rows}</div>
          <div className="detail">{rows}</div>
        </div>
      )}
    </div>
  );
}

interface MessageProps {
  title: string;
  body?: string;
  isError?: boolean;
  children?: ReactNode;
}

export function Message({ title, body, isError = false, children }: MessageProps) {
  return (
    <div className="message" role={isError ? "alert" : undefined}>
      <h2>{title}</h2>
      {body && <p>{body}</p>}
      {children}
    </div>
  );
}

/** A failed save. "Try again" shows only when the server says a retry can work. */
export function SaveError({
  failure,
  onRetry,
  onDismiss,
}: {
  failure: SaveFailure;
  onRetry?: () => void;
  onDismiss?: () => void;
}) {
  const { t } = useTranslation();
  return (
    <p className="save-error" role="alert">
      {t(`errors.${failure.code}`)}
      {failure.retryable && onRetry && (
        <button type="button" className="link" onClick={onRetry}>
          <Icon name="retry" /> {t("common.retry")}
        </button>
      )}
      {!failure.retryable && onDismiss && (
        <button type="button" className="link" onClick={onDismiss}>
          {t("common.dismiss")}
        </button>
      )}
    </p>
  );
}
