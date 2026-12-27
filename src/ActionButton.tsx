/**
 * The one button for each thing done to something: one icon per job, everywhere ("40 ways to do something that
 * should be 1"). The word is on hover. Remove is a round ×: off the canvas, and Undo brings it back. Trash is a
 * recycling sign (restorable from the trash); Delete is a trash can, in red (for good). Edit and Rename are a pencil; Duplicate,
 * two pages; Restore, out of the trash, an arrow turning back.
 */
export type ActionKind = "remove" | "trash" | "restore" | "delete" | "edit" | "duplicate";

const ICON: Record<ActionKind, string> = {
  remove: "bi-x-lg",
  trash: "bi-recycle",
  restore: "bi-arrow-counterclockwise",
  delete: "bi-trash",
  edit: "bi-pencil",
  duplicate: "bi-copy",
};

export function ActionButton({
  kind,
  onClick,
  title,
  label,
  className,
  onPointerDown,
  ariaExpanded,
}: {
  kind: ActionKind;
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  /** What it does, on hover. */
  title: string;
  /** For a screen reader, when the title is long. */
  label?: string;
  /** Where it sits: each place's own. Its look is this component's. */
  className?: string;
  onPointerDown?: (e: React.PointerEvent<HTMLButtonElement>) => void;
  ariaExpanded?: boolean;
}) {
  return (
    <button
      type="button"
      className={`action-btn action-${kind}${className ? ` ${className}` : ""}`}
      title={title}
      aria-label={label ?? title}
      aria-expanded={ariaExpanded}
      onClick={onClick}
      onPointerDown={onPointerDown}
    >
      <i className={`bi ${ICON[kind]}`} aria-hidden />
    </button>
  );
}
