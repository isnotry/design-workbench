type Props = {
  name: IconName;
  size?: number;
  className?: string;
};

export type IconName =
  | "brush"
  | "lasso"
  | "undo"
  | "trash"
  | "image"
  | "settings"
  | "sparkles"
  | "download"
  | "close"
  | "key"
  | "arrow";

const paths: Record<IconName, string> = {
  brush:
    "M4 20c2.5.4 4.2-.3 5.4-1.6 1-1.1 1.2-2.6.4-3.7-.9-1.2-2.7-1.3-3.9-.4-1.6 1.2-2.4 3.3-1.9 5.7Z M10.2 14.2 19 5.4a1.9 1.9 0 0 0-2.7-2.7l-8.8 8.8",
  lasso:
    "M19 11.2a7.5 5.2 0 1 1-15 0 7.5 5.2 0 1 1 15 0Z M7.4 15.9 6 19.2 M4.6 20.8h.01",
  undo: "M4 9h9a6 6 0 1 1 0 12h-3 M4 9l4.5-4.5 M4 9l4.5 4.5",
  trash:
    "M4 7h16 M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2 M6.5 7l.8 12a1.5 1.5 0 0 0 1.5 1.4h6.4a1.5 1.5 0 0 0 1.5-1.4l.8-12 M10 11v6 M14 11v6",
  image:
    "M4 5h16v14H4z M4 15.5 9 11l4 3.5 3-2.5 4 3.5 M15.5 8.5a1.2 1.2 0 1 0 0 .1Z",
  settings:
    "M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4Z M19.4 14.4a1.4 1.4 0 0 0 .3 1.6l.1.1a1.7 1.7 0 1 1-2.4 2.4l-.1-.1a1.4 1.4 0 0 0-2.4 1v.2a1.7 1.7 0 1 1-3.4 0v-.1a1.4 1.4 0 0 0-2.4-1l-.1.1a1.7 1.7 0 1 1-2.4-2.4l.1-.1a1.4 1.4 0 0 0-1-2.4H5.6a1.7 1.7 0 1 1 0-3.4h.1a1.4 1.4 0 0 0 1-2.4l-.1-.1A1.7 1.7 0 1 1 9 5.1l.1.1a1.4 1.4 0 0 0 2.4-1V4a1.7 1.7 0 1 1 3.4 0v.1a1.4 1.4 0 0 0 2.4 1l.1-.1a1.7 1.7 0 1 1 2.4 2.4l-.1.1a1.4 1.4 0 0 0 1 2.4h.2a1.7 1.7 0 1 1 0 3.4h-.1a1.4 1.4 0 0 0-1.2.8Z",
  sparkles:
    "M12 3.5 13.7 9l5.3 1.8-5.3 1.9L12 18l-1.7-5.3L5 10.8 10.3 9 12 3.5Z M18.5 15.5l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7.7-2Z",
  download: "M12 4v10 M8 10.5l4 4 4-4 M5 19.5h14",
  close: "M6 6l12 12 M18 6 6 18",
  key: "M14.5 4a5.5 5.5 0 1 0-3.8 9.3L4 20v1h4v-2h2v-2h2l1.7-1.7A5.5 5.5 0 0 0 14.5 4Z M16.5 8.5h.01",
  arrow: "M5 12h13 M13 6l6 6-6 6",
};

export default function Icon({ name, size = 18, className }: Props) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}
