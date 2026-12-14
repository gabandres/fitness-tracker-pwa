import { GoogleAuth } from "google-auth-library";
import { googleWebClient, type GoogleClient } from "./googledrive";

/**
 * The project's Google web client for this deployment: the function's own
 * service account reads Firebase Auth's Google provider config. Kept apart
 * from `googledrive.ts` so the specs import the provider without
 * google-auth-library.
 */
const auth = new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/cloud-platform"] });

export async function googleClientForProject(): Promise<GoogleClient> {
  const projectId = process.env.GCLOUD_PROJECT ?? process.env.GOOGLE_CLOUD_PROJECT ?? (await auth.getProjectId());
  return googleWebClient(projectId, async () => {
    const t = await auth.getAccessToken();
    if (!t) throw new Error("no access token");
    return t;
  });
}
