export const CODIGO_CATASTRAL_REGEX = /\d{2}\.\d{3}\.\d+\.\d+-\d+/;

export function extraerCodigoCatastral(...fuentes: (string | null | undefined)[]): string | null {
  for (const fuente of fuentes) {
    if (!fuente) continue;
    const match = fuente.trim().match(CODIGO_CATASTRAL_REGEX);
    if (match) return match[0];
  }
  return null;
}
