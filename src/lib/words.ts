/** The words of whatever was thrown, for showing to people. */
export const words = (e: unknown): string => (e instanceof Error ? e.message : String(e))
