import { useEffect } from 'react';
import { useRouter } from 'expo-router';

/**
 * `ignia://cloud-export-return?code=…` — the redirect the OneDrive consent
 * ends on (`CLOUD_EXPORT_REDIRECT_PATH`, `lib/cloud-export.ts`).
 *
 * On iOS the auth session swallows the URL and this never mounts. On Android
 * expo-router ALSO routes the deep link here while `promptAsync` receives it
 * on the Cloud export screen underneath; that screen finishes the link, so
 * this one only steps back to it. Nothing here reads the code: the PKCE
 * verifier that makes it redeemable lives only in that screen's request.
 */
export default function CloudExportReturn() {
  const router = useRouter();
  useEffect(() => {
    const r = router as typeof router & { canGoBack?: () => boolean };
    if (typeof r.canGoBack === 'function' && r.canGoBack()) router.back();
    else router.replace('/settings-cloud-export');
  }, [router]);
  return null;
}
