import type { ReactNode } from "react";
import type { TripIcon } from "../types";

const Svg = ({ children, size = 20 }: { children: ReactNode; size?: number }) => (
  <svg className="ic" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);

const TRIP: Record<TripIcon, ReactNode> = {
  schule: <><path d="M2 9l10-5 10 5-10 5z" /><path d="M6 11.5V16c0 1.4 2.7 2.8 6 2.8s6-1.4 6-2.8v-4.5M22 9v5" /></>,
  arbeit: <><rect x="3" y="7.5" width="18" height="12" rx="2" /><path d="M9 7.5V6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v1.5M3 13h18" /></>,
  zug: <><rect x="5" y="3" width="14" height="14" rx="3" /><path d="M5 11h14M8.5 14h.01M15.5 14h.01M8 17l-2 4M16 17l2 4" /></>,
  arzt: <><rect x="3" y="3" width="18" height="18" rx="4" /><path d="M12 8v8M8 12h8" /></>,
  sport: <><circle cx="12" cy="12" r="9" /><path d="M12 7.5l4.3 3.1-1.6 5H9.3l-1.6-5zM12 3v4.5M20.6 10l-4.3.6M17.3 19.3l-2.6-3.7M6.7 19.3l2.6-3.7M3.4 10l4.3.6" /></>,
  musik: <><circle cx="7" cy="18" r="3" /><circle cx="17" cy="16" r="3" /><path d="M10 18V6l10-2v12" /></>,
  einkauf: <><path d="M5 8h14l-1 12H6z" /><path d="M9 10.5V7a3 3 0 0 1 6 0v3.5" /></>,
  herz: <path d="M12 20s-8-4.9-8-10.6A4.4 4.4 0 0 1 12 7a4.4 4.4 0 0 1 8 2.4C20 15.1 12 20 12 20z" />
};
export const TripGlyph = ({ icon, size }: { icon: TripIcon; size?: number }) => <Svg size={size}>{TRIP[icon]}</Svg>;

const UI = {
  plus: <path d="M12 5v14M5 12h14" />,
  edit: <><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="M13.5 6.5l4 4" /></>,
  left: <path d="M15 5l-7 7 7 7" />,
  right: <path d="M9 5l7 7-7 7" />,
  refresh: <><path d="M20 11a8 8 0 1 0-.6 4" /><path d="M20 4v7h-7" /></>,
  share: <><path d="M12 15V3M8 6.5L12 3l4 3.5" /><path d="M6 11H5v10h14V11h-1" /></>,
  calendar: <><rect x="3.5" y="5" width="17" height="16" rx="2" /><path d="M3.5 10h17M8 3v4M16 3v4M12 13v5M9.5 15.5h5" /></>,
  best: <><path d="M5 20V9M12 20V4M19 20v-7" /><path d="M3 20h18" /></>,
  route: <><circle cx="6" cy="19" r="2.4" /><circle cx="18" cy="5" r="2.4" /><path d="M8.5 19H15a3.5 3.5 0 0 0 0-7H9a3.5 3.5 0 0 1 0-7h6.5" /></>,
  timeline: <path d="M4 6h9M8 12h10M12 18h8" />,
  list: <path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" />,
  grip: <path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" strokeWidth="3" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  gear: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" /></>
} satisfies Record<string, ReactNode>;
export const Icon = ({ name, size }: { name: keyof typeof UI; size?: number }) => <Svg size={size}>{UI[name]}</Svg>;
