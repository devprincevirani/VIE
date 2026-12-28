import type { ReadyMadeProfile } from "@vie/contracts";
import { propertyListing } from "./property-listing.js";
import { receipt } from "./receipt.js";
import { shopShelf } from "./shop-shelf.js";
import { siteSafety } from "./site-safety.js";
import { vehicleDamage } from "./vehicle-damage.js";

/** Templates to start from, in the order that people see. For a new one, copy a file and add it here. */
export const readyMadeProfiles: ReadyMadeProfile[] = [
  vehicleDamage,
  shopShelf,
  propertyListing,
  siteSafety,
  receipt,
];
