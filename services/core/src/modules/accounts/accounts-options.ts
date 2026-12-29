export interface AccountsOptions {
  /** The organization of everyone who has an account. */
  organizationId: string;
  /** True for a VIE with a public address, which always has https. */
  isPublic: boolean;
  /** True when every request came through Cloudflare, as on Render. See internet-address.ts. */
  isBehindCloudflare: boolean;
  /** What a person must know to make the account of the admin. Always there when VIE is public. */
  setupPassword: string | undefined;
  /** Start of every key in Redis. */
  prefix: string;
}
export const ACCOUNTS_OPTIONS = Symbol("AccountsOptions");
