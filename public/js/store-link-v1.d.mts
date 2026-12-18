// Types for store-link-v1.mjs, so src/app/utils/store-link.spec.ts can import it.
export declare const APPLE_PROVIDER_TOKEN: string;
export declare const APP_STORE_ID: string;
export declare const PLAY_PACKAGE: string;
export interface StoreTargets {
  ios: string;
  android: string;
  redirect: string | null;
}
export declare function sanitizeCampaign(value: unknown): string;
export declare function storeTargets(
  search: string,
  ua: string,
  platform: string,
  maxTouchPoints: number,
  providerToken?: string,
): StoreTargets;
export declare function applyStoreLinks(
  doc?: Pick<Document, 'querySelectorAll'>,
  loc?: Pick<Location, 'search' | 'replace'>,
  nav?: Pick<Navigator, 'userAgent' | 'platform' | 'maxTouchPoints'>,
): StoreTargets;
