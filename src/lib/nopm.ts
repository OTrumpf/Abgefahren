/** Hält Passwortmanager (1Password, LastPass, Bitwarden, Browser) aus Feldern heraus, die keine Zugangsdaten sind */
export const NO_PM = {
  autoComplete: "off",
  "data-1p-ignore": true,
  "data-lpignore": "true",
  "data-bwignore": "true",
  "data-form-type": "other"
} as const;
