/** Arabic (٠-٩) and Persian/Kurdish (۰-۹) digits as 0-9; every other letter stays. */
export const westernDigits = (text: string): string =>
  text
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
