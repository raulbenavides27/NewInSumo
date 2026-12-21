/** Corrige únicamente la errata conocida del cargo laboral; conserva mayúsculas y otros cargos. */
export function normalizarCargo(cargo: string | null | undefined): string {
  return (cargo || '').replace(/\bcordinador(?:a|es|as)?\b/gi, palabra =>
    palabra.slice(0, 2) + palabra[1] + palabra.slice(2)
  );
}

export type EstadoConsultaSku = 'buscando' | 'encontrado' | 'no-encontrado' | 'error';
export interface ConsultaSku {
  sku: string;
  estado: EstadoConsultaSku;
  descripcion?: string;
}

export function normalizarSku(sku: string | null | undefined): string {
  return (sku || '').trim().toLowerCase();
}

/** Evita anunciar una coincidencia de un SKU anterior o de una fila eliminada. */
export function estadoConsultaSku(sku: string, consulta?: ConsultaSku): EstadoConsultaSku | undefined {
  return consulta && consulta.sku === normalizarSku(sku) ? consulta.estado : undefined;
}
