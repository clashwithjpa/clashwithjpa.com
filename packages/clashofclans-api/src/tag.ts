/** The game reads the letter O as a zero but always answers with the zero, so compare tags through this too. */
export const gameTag = (tag: string) => `#${tag.replace(/[\s#]/g, "").toUpperCase().replaceAll("O", "0")}`;
