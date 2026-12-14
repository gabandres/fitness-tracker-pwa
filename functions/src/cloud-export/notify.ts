import type { Firestore } from "firebase-admin/firestore";
import type { CloudExportNotice } from "../_core/cloud-export";
import { isExpoPushToken } from "../announce-ota";
import { emailLocale, type EmailLocale } from "../locales";
import type { HttpDeps } from "./http";

/**
 * Telling the user a scheduled export needs them.
 *
 * Two channels, and the first always happens:
 * 1. **In-app**: the runner writes `attention` ('failing' | 'disconnected') on
 *    `users/{uid}/integrations/cloudExport`, which the Settings screen shows.
 * 2. **Push**, when the account has an `expoPushToken` (the only push path the
 *    functions have — `announce-ota.ts` sends silent ones through the same
 *    Expo API; this one is visible). No token, no push; the in-app flag stays.
 *
 * The text names no file, folder, date or number — a lock screen is public.
 */
const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";

const COPY: Record<EmailLocale, Record<CloudExportNotice, { title: string; body: string }>> = {
  en: {
    "failure-streak": {
      title: "Cloud export isn't working",
      body: "Your daily Ignia export has failed two days in a row. Open Settings to check it.",
    },
    disconnected: {
      title: "Cloud export disconnected",
      body: "Ignia lost access to your cloud storage. Open Settings to connect it again.",
    },
  },
  "es-PR": {
    "failure-streak": {
      title: "La exportación a la nube no funciona",
      body: "Tu exportación diaria de Ignia falló dos días seguidos. Abre Ajustes para revisarla.",
    },
    disconnected: {
      title: "Exportación a la nube desconectada",
      body: "Ignia perdió el acceso a tu almacenamiento en la nube. Abre Ajustes para conectarlo otra vez.",
    },
  },
  "pt-BR": {
    "failure-streak": {
      title: "A exportação para a nuvem não está funcionando",
      body: "Sua exportação diária do Ignia falhou dois dias seguidos. Abra Ajustes para verificar.",
    },
    disconnected: {
      title: "Exportação para a nuvem desconectada",
      body: "O Ignia perdeu o acesso ao seu armazenamento na nuvem. Abra Ajustes para conectar de novo.",
    },
  },
};

export function noticeCopy(notice: CloudExportNotice, preferredLocale: unknown): { title: string; body: string } {
  return COPY[emailLocale(typeof preferredLocale === "string" ? preferredLocale : undefined)][notice];
}

/** Send the push if the account can receive one. Best-effort: a failed push
 *  never fails the run (the in-app flag is already written). */
export async function sendNotice(db: Firestore, http: HttpDeps, uid: string, notice: CloudExportNotice): Promise<"sent" | "no-token" | "failed"> {
  const profile = (await db.doc(`users/${uid}`).get()).data() ?? {};
  const token = profile.expoPushToken;
  if (!isExpoPushToken(token)) return "no-token";
  const { title, body } = noticeCopy(notice, profile.preferredLocale);
  try {
    const res = await http.fetch(EXPO_PUSH_URL, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify([{ to: token, title, body, data: { type: "cloud-export", notice } }]),
    });
    return res.ok ? "sent" : "failed";
  } catch {
    return "failed";
  }
}
