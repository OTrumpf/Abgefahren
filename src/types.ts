export type LatLng = [number, number];

/** Haltestelle, wie sie in den Einstellungen gespeichert wird. */
export interface Stop { id: string; name: string; place: string }
/** Treffer der Haltestellensuche. */
export interface StopHit extends Stop { types: string[] }

/** Ein Abschnitt einer Verbindung (Fahrzeug oder Fußweg), unabhängig vom Verkehrsverbund. */
export interface Leg {
  type: string;            // SBAHN, UBAHN, TRAM, BUS, REGIONAL_BUS, BAHN, PEDESTRIAN, …
  line: string;
  dest: string;
  from: string;
  to: string;
  fromId: string | null;   // DHID der Haltestelle (z. B. de:09174:6800)
  toId: string | null;
  platform?: string;
  toPlatform?: string;
  platformChanged: boolean;
  depPlan: Date;
  arrPlan: Date;
  depDelay: number | null;
  arrDelay: number | null;
  rt: boolean;
  cancelled: boolean;
  depReal: Date;
  arrReal: Date;
  dur: number;
  msgs: string[];
  fromLL: LatLng | null;
  toLL: LatLng | null;
  poly: LatLng[] | null;
}

export type TransferStatus = "ok" | "warn" | "bad";
export interface Transfer {
  at: string;
  afterIdx: number;
  toIdx: number;
  walk: number;
  planned: number;
  real: number;
  total: number;
  totalPlan: number;
  status: TransferStatus;
}

export interface Conn {
  legs: Leg[];
  vehicles: Leg[];
  transfers: Transfer[];
  via: string;
  anyRt: boolean;
  risky: boolean;
  tight: boolean;
  sig: string;
  readonly cancelled: boolean;
  depPlan: Date;
  depReal: Date;
  arrPlan: Date;
  arrReal: Date;
  firstVehicle: Leg;
  custom?: boolean;
  extra?: boolean;
  /** Zwischenstand aus dem Speicher, noch nicht von der Auskunft bestätigt */
  cached?: "last" | "pattern";
}

/** Eintrag einer Abfahrtstafel. */
export interface Departure {
  label: string;
  destination: string;
  type: string;
  planned: Date;
  real: Date;
  realtime: boolean;
  delay: number | null;
  platform?: string;
  platformChanged: boolean;
  cancelled: boolean;
  messages: string[];
}

export type Dir = "hin" | "rueck";
export type When = "now" | "start" | "end";
export type ModeId = "schule" | "arbeit" | "pendeln" | "termin" | "unregelmaessig";

export interface Settings {
  providerId: string;
  mode: ModeId;
  startLead: number;
  endLead: number;
  schoolStart: string;
  schoolEnd: string;
  startStops: Stop[];
  endStops: Stop[];
  /** Wochentage, an denen die Strecke gebraucht wird (0 = Sonntag … 6 = Samstag) */
  days: number[];
  /** Fußweg in Minuten zwischen Zuhause und Start bzw. zwischen Ziel-Haltestelle und Ziel */
  walkStart: number;
  walkEnd: number;
  startIdx: number;
  endIdx: number;
  /** Schulweg in den Schulferien in der Streckenauswahl ausblenden */
  skipHolidays: boolean;
  /** Bundesland für die Ferien ("BY" …); leer = aus dem Verkehrsverbund ableiten */
  holidayState: string;
  dbOn: boolean;
  dbProxy: string;
  dbId: string;
  dbKey: string;
}

export interface Ctx {
  mode: When;
  now: Date;
  /** Abfahrt ab diesem Zeitpunkt (Regler bei „Unregelmäßig“); fehlt = jetzt */
  at?: Date;
  day?: Date;
  deadline?: Date;
  latest?: Date;
  first?: Date;
  end?: Date;
  earliest?: Date;
  regular?: Date;
  /** Fußweg bis zur ersten Haltestelle in Minuten */
  walk?: number;
  /** Fußweg ab der letzten Haltestelle in Minuten */
  walkAfter?: number;
}

export type TripIcon = "schule" | "arbeit" | "zug" | "arzt" | "sport" | "musik" | "einkauf" | "herz";
/** Gespeicherte Strecke, z. B. „Schule“, „Arbeit“ oder „Zahnarzt“ */
export interface Trip { id: string; name: string; icon: TripIcon; settings: Settings }
export type Theme = "auto" | "light" | "dark";
/** 360°-Ansicht an Haltestellen: aus, Google Street View oder Mapillary */
export type View360 = "off" | "google" | "mapillary";
export interface Prefs { theme: Theme; autoTrip: boolean; view360: View360 }

export interface GoneEntry {
  stop: string;
  line: string;
  dest: string;
  type: string;
  depPlan: Date;
  from: string;
  msgs: string[];
  db?: boolean;
}
