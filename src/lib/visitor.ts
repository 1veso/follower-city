const CONSENT = "fc_consent";
const VID = "fc_vid";

function cookie(name: string, value: string, maxAge: number) {
  document.cookie = `${name}=${value}; Path=/; Max-Age=${maxAge}; SameSite=Lax`;
}

export function readConsent(): "granted" | "denied" | null {
  try {
    const value = localStorage.getItem(CONSENT);
    return value === "granted" || value === "denied" ? value : null;
  } catch {
    return null;
  }
}

export function visitorId(): string | null {
  if (readConsent() !== "granted") return null;
  try {
    return localStorage.getItem(VID);
  } catch {
    return null;
  }
}

export function grantConsent(): string {
  const id = crypto.randomUUID();
  localStorage.setItem(CONSENT, "granted");
  localStorage.setItem(VID, id);
  cookie(VID, id, 60 * 60 * 24 * 365);
  cookie(CONSENT, "granted", 60 * 60 * 24 * 365);
  return id;
}

export function denyConsent() {
  localStorage.setItem(CONSENT, "denied");
  localStorage.removeItem(VID);
  cookie(VID, "", 0);
  cookie(CONSENT, "denied", 60 * 60 * 24 * 365);
}
