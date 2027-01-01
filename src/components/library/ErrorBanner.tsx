import type { Theme } from "../../styles/tokens";
import { useI18n } from "../../i18n/useI18n";
import { alertBox } from "../../styles/surfaces";

export function ErrorBanner({
  theme,
  message,
}: {
  theme: Theme;
  message: string;
}) {
  const { tr } = useI18n();
  return (
    <div
      style={{
        padding: "10px 14px",
        ...alertBox(theme, "danger"),
        borderRadius: 8,
        color: theme.ink,
        fontSize: 12,
        marginBottom: 20,
      }}
    >
      <strong style={{ fontWeight: 600 }}>
        {tr("library.importFailedPrefix")}
      </strong>{" "}
      {message}
    </div>
  );
}
