export const httpUrlPrefixRegex = /^https?:\/\//i;
export const explicitUrlSchemeRegex = /^[a-z][a-z0-9+.-]*:\/\//i;
export const unsafeUrlSchemeRegex =
  /^(?:javascript|data|file|vbscript|about|blob):/i;
export const bangQueryPrefixRegex = /^(![a-z0-9][a-z0-9_-]{0,15})(?:\s+|$)/i;
export const whitespaceOrBackslashRegex = /[\s\\]/;
export const templateBraceRegex = /[{}]/;
export const searchWordsRegex = /\s+/u;

export const identifierPattern = "^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$";
export const engineIdPattern = "^[a-z][a-z0-9-]{0,31}$";
export const displayNamePattern = "^(?=.*\\S)[^\\x00-\\x1f\\x7f]+$";
export const plainTextPattern = "^[^\\x00-\\x1f\\x7f]+$";
export const bangPattern = "^![a-zA-Z0-9][a-zA-Z0-9_-]{0,15}$";
export const revisionPattern = "^[a-f0-9]{64}$";
