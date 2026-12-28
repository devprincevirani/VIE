const factor = Number(process.env.TIME_LIMIT_FACTOR ?? 1);
if (!(factor >= 1 && factor <= 10)) throw new Error("TIME_LIMIT_FACTOR must be from 1 to 10");

/**
 * How long VIE waits for its own parts, such as the database. On a server with a tenth of a
 * processor core they are only slow, not down, so TIME_LIMIT_FACTOR gives them more time.
 */
export const timeLimit = (milliseconds: number): number => milliseconds * factor;
