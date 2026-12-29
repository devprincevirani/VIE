import type { IconName } from "../ui/icon";

/** For pages that people seldom need. They stay out of the way of the others. */
export const HELP_GROUP = "Help";

/** The groups of the menu, in this order. */
export const MENU_GROUPS = ["Photos", "Set up", HELP_GROUP] as const;

/** One page of VIE. A file in the folder "screens" with this as its default export is a new page. */
export interface Screen {
  /** The address, such as "/webhooks". */
  path: `/${string}`;
  /** The large words on top, and the name of the browser tab. */
  title: string;
  /** One sentence for search and for people who share the address. */
  description: string;
  /** Leave it out for a page that only other pages open. */
  menu?: {
    group: (typeof MENU_GROUPS)[number];
    icon: IconName;
    /** A lower number comes first in its group. */
    order: number;
    /** A shorter name than the title. */
    name?: string;
  };
  /** One line under the title. */
  intro?: string;
  /** Buttons next to the title. */
  actions?: React.ReactNode;
  /** True when a block shows its own title, for example because it changes. */
  ownTitle?: boolean;
  /** A user does not see it in the menu, and opening it says that only an admin can. */
  forAdmins?: boolean;
  /** Also opens when nobody is logged in, or when VIE cannot say who is. */
  withoutLogin?: boolean;
  /** Not in the version that people use. */
  onlyInDevelopment?: boolean;
  /** Ready blocks from "kit", or any element for something special. */
  blocks: React.ReactNode[];
}

export const definePage = (screen: Screen): Screen => screen;
