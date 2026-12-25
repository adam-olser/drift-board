/** The modifier as printed on this keyboard; handlers accept both ⌘ and Ctrl everywhere. */
export const MOD = /Mac|iPhone|iPad/.test(navigator.userAgent) ? '⌘' : 'Ctrl';
