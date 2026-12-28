/** For whom something happens, and because of which request. */
export interface RequestContext {
  organizationId: string;
  requestId: string;
}

/** Everything belongs to this organization until M4 adds accounts. */
export const TEST_ORGANIZATION_ID = "0199a000-0000-7000-8000-000000000001";
