/** Erkennung von Betriebssystem und Browser für den Hinweis „Zum Startbildschirm hinzufügen“ */

export type Os = "ios" | "android" | "other";
export type Browser = "safari" | "chrome" | "firefox" | "samsung" | "edge" | "opera" | "other";

export interface Env { os: Os; browser: Browser; ipad: boolean }

export interface EnvInput { ua: string; platform?: string; maxTouchPoints?: number }

/** iPadOS 13+ meldet sich als „Macintosh“, hat aber Touch; echte Macs haben keine Touchpunkte. */
export function detectEnv({ ua, platform = "", maxTouchPoints = 0 }: EnvInput): Env {
  const ipadOs = /Macintosh/.test(ua) && (platform === "MacIntel" || platform === "") && maxTouchPoints > 1;
  const ios = /iPhone|iPad|iPod/.test(ua) || ipadOs;
  const ipad = /iPad/.test(ua) || ipadOs;
  const android = /Android/.test(ua);
  const os: Os = ios ? "ios" : android ? "android" : "other";

  let browser: Browser = "other";
  if (/SamsungBrowser/.test(ua)) browser = "samsung";
  else if (/EdgiOS|EdgA|Edg\//.test(ua)) browser = "edge";
  else if (/OPiOS|OPR\/|Opera/.test(ua)) browser = "opera";
  else if (/FxiOS|Firefox/.test(ua)) browser = "firefox";
  else if (/CriOS|Chrome\//.test(ua)) browser = "chrome";
  else if (/Safari\//.test(ua) || (ios && /AppleWebKit/.test(ua))) browser = "safari";
  return { os, browser, ipad };
}

export function currentEnv(): Env {
  if (typeof navigator === "undefined") return { os: "other", browser: "other", ipad: false };
  return detectEnv({ ua: navigator.userAgent, platform: navigator.platform, maxTouchPoints: navigator.maxTouchPoints });
}

/** Läuft die Seite schon als installierte App (Startbildschirm)? */
export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true
    || (window.matchMedia?.("(display-mode: standalone)").matches ?? false)
    || (window.matchMedia?.("(display-mode: fullscreen)").matches ?? false)
    || (window.matchMedia?.("(display-mode: minimal-ui)").matches ?? false);
}

export interface InstallGuide {
  title: string;
  steps: string[];
  note?: string;
}

/** Anleitung je Umgebung. `canPrompt`: Android-Browser hat den Installationsdialog (beforeinstallprompt) angeboten. */
export function installGuide(env: Env, canPrompt = false): InstallGuide | null {
  const device = env.ipad ? "iPad" : env.os === "ios" ? "iPhone" : "Gerät";
  if (env.os === "ios") {
    switch (env.browser) {
      case "safari":
        return { title: `Auf dem ${device} als App ablegen`, steps: ["Tippe unten oder oben in Safari auf Teilen (Quadrat mit Pfeil nach oben).", "Wähle „Zum Home-Bildschirm“.", "Tippe oben rechts auf „Hinzufügen“."] };
      case "chrome":
        return { title: `Auf dem ${device} als App ablegen`, steps: ["Tippe in Chrome oben rechts auf Teilen (Quadrat mit Pfeil nach oben).", "Wähle „Zum Home-Bildschirm“.", "Tippe auf „Hinzufügen“."] };
      case "firefox":
        return { title: `Auf dem ${device} als App ablegen`, steps: ["Tippe in Firefox unten rechts auf das Menü (drei Striche).", "Wähle „Teilen“ und dann „Zum Home-Bildschirm“.", "Tippe auf „Hinzufügen“."], note: "Klappt das nicht, öffne die Seite in Safari." };
      case "edge":
        return { title: `Auf dem ${device} als App ablegen`, steps: ["Tippe in Edge unten auf das Menü (drei Punkte).", "Wähle „Teilen“ und dann „Zum Home-Bildschirm“.", "Tippe auf „Hinzufügen“."], note: "Klappt das nicht, öffne die Seite in Safari." };
      default:
        return { title: `Auf dem ${device} als App ablegen`, steps: ["Öffne die Seite in Safari.", "Tippe auf Teilen (Quadrat mit Pfeil nach oben).", "Wähle „Zum Home-Bildschirm“ und tippe auf „Hinzufügen“."], note: "Nur Safari und die meisten anderen iOS-Browser unterstützen das; Safari ist am sichersten." };
    }
  }
  if (env.os === "android") {
    switch (env.browser) {
      case "chrome":
        return { title: "Auf dem Android-Gerät als App ablegen", steps: ["Tippe in Chrome oben rechts auf das Menü (drei Punkte).", "Wähle „App installieren“ oder „Zum Startbildschirm hinzufügen“.", "Bestätige mit „Installieren“."] };
      case "samsung":
        return { title: "Auf dem Samsung-Gerät als App ablegen", steps: ["Tippe in Samsung Internet unten rechts auf das Menü (drei Striche).", "Wähle „Seite hinzufügen zu“ und dann „Startbildschirm“.", "Bestätige mit „Hinzufügen“."] };
      case "firefox":
        return { title: "Auf dem Android-Gerät als App ablegen", steps: ["Tippe in Firefox oben oder unten rechts auf das Menü (drei Punkte).", "Wähle „Installieren“ oder „Zum Startbildschirm hinzufügen“.", "Bestätige mit „Hinzufügen“."] };
      case "edge":
        return { title: "Auf dem Android-Gerät als App ablegen", steps: ["Tippe in Edge unten auf das Menü (drei Punkte).", "Wähle „Zum Telefon hinzufügen“.", "Bestätige mit „Installieren“."] };
      default:
        return { title: "Auf dem Android-Gerät als App ablegen", steps: ["Öffne das Browsermenü (meist drei Punkte).", "Wähle „App installieren“ oder „Zum Startbildschirm hinzufügen“.", "Bestätige die Nachfrage."], note: canPrompt ? undefined : "Die Bezeichnung hängt vom Browser ab." };
    }
  }
  return null;
}
