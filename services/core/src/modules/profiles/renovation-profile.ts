import type { BuiltInProfile } from "./rules/definition.js";

/**
 * What VIE looks for in photos of a home. This is data: after a change here, the next analysis
 * publishes a new version by itself.
 */
export const renovationProfile: BuiltInProfile = {
  name: "Renovation",
  description: "Finds fixtures, materials and damage in photos of a home, and their condition.",
  definition: {
    key: "objects",
    task: {
      type: "detect",
      labels: [
        { name: "window", description: "A window with its frame and glass." },
        { name: "door", description: "A room, entrance or balcony door, open or closed." },
        {
          name: "kitchen_cabinet",
          description: "A kitchen cupboard or drawer unit, on the wall or on the floor.",
        },
        { name: "countertop", description: "The flat work surface on top of kitchen cabinets." },
        { name: "sink", description: "A basin for washing, in a kitchen, bathroom or laundry." },
        { name: "faucet", description: "A tap that gives water at a sink, bathtub or shower." },
        { name: "stove", description: "A cooktop with burners or heating plates." },
        { name: "oven", description: "An oven with a door, built in or below a stove." },
        { name: "refrigerator", description: "A fridge or freezer." },
        { name: "dishwasher", description: "A machine that washes dishes, with its front door." },
        { name: "toilet", description: "A toilet with its bowl, seat and tank." },
        { name: "bathtub", description: "A tub for bathing." },
        { name: "shower", description: "A shower area with its cabin, tray or shower head." },
        {
          name: "bathroom_vanity",
          description: "A bathroom cabinet below or around the washbasin.",
        },
        { name: "mirror", description: "A mirror fixed to a wall or cabinet." },
        { name: "ceiling_light", description: "A lamp on, in or hanging from the ceiling." },
        { name: "ceiling_fan", description: "A fan with blades that hangs from the ceiling." },
        { name: "radiator", description: "A heater on a wall or on the floor below a window." },
        { name: "electrical_outlet", description: "A wall socket for electrical plugs." },
        { name: "light_switch", description: "A switch on a wall that turns lights on and off." },
        {
          name: "floor",
          description: "The visible floor of the room, such as wood, laminate, carpet or stone.",
        },
        { name: "tile", description: "An area of tiles on a wall or floor." },
        {
          name: "wall_damage",
          description: "A crack, hole, or peeling paint or wallpaper on a wall or ceiling.",
        },
        {
          name: "water_damage",
          description: "A water stain, mold or swollen material caused by moisture.",
        },
        { name: "stairs", description: "Steps between floors, with their railing." },
        { name: "fireplace", description: "A fireplace or wood stove with its surround." },
      ],
      attributes: [{ name: "condition", allowed_values: ["good", "worn", "damaged"] }],
    },
    // The local AI runs on a normal computer and can be slow.
    time_limit_seconds: { local: 900, online: 180 },
  },
};

/** No other profile can have this name, because the built-in one is always there first. */
export const isBuiltIn = ({ name }: { name: string }): boolean => name === renovationProfile.name;
