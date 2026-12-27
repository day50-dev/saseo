/**
 * The one close: every panel, dialog, pop-up and bar closes with this, so they all look and act the same.
 * (Removing something from the canvas is a different act, with its own button.)
 */
export function CloseButton({ onClick, label = "Close", title, className }: { onClick: () => void; label?: string; title?: string; className?: string }) {
  return (
    <button type="button" className={`close-btn${className ? ` ${className}` : ""}`} aria-label={label} title={title ?? label} onClick={onClick}>
      <i className="bi bi-x-lg" aria-hidden />
    </button>
  );
}
