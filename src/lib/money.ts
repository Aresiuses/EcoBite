/** Every price in the app: "RM 3.50". The space never breaks, so RM stays on the same line as its number. */
export function rm(n: number | string | null | undefined): string {
    return `RM\u00A0${Number(n ?? 0).toFixed(2)}`;
}
