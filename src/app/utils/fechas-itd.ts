/** Las fechas civiles de recepción no se deben interpretar como instantes UTC. */
type RegistroFechas = { fechaCreacion?: unknown; fechaRecepcion?: unknown; fechaDeclarada?: unknown };

function fechaCivilValida(iso: string): string {
  const fecha = new Date(iso + 'T00:00:00Z');
  return Number.isFinite(fecha.getTime()) && fecha.toISOString().slice(0, 10) === iso ? iso : '';
}

function fechaInstanteChile(valor: unknown): string {
  let fecha: Date;
  try {
    if (valor instanceof Date) fecha = valor;
    else if (valor && typeof (valor as { toDate?: unknown }).toDate === 'function') {
      fecha = (valor as { toDate: () => Date }).toDate();
    } else if (typeof valor === 'string' || typeof valor === 'number') fecha = new Date(valor);
    else return '';
    if (!(fecha instanceof Date) || !Number.isFinite(fecha.getTime())) return '';
    const partes = new Intl.DateTimeFormat('es-CL', {
      timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit'
    }).formatToParts(fecha);
    const obtener = (tipo: string) => partes.find(parte => parte.type === tipo)?.value || '';
    return fechaCivilValida(obtener('year') + '-' + obtener('month') + '-' + obtener('day'));
  } catch {
    return '';
  }
}

/** Valor civil canónico para el input date; también admite cadenas de registros históricos. */
export function normalizarFechaRecepcion(valor: unknown): string {
  if (typeof valor === 'string') {
    const texto = valor.trim();
    const iso = /^(\d{4}-\d{2}-\d{2})(?:T.*)?$/.exec(texto);
    if (iso) return fechaCivilValida(iso[1]);
    const local = /^(\d{2})[/-](\d{2})[/-](\d{4})$/.exec(texto);
    if (local) return fechaCivilValida(local[3] + '-' + local[2] + '-' + local[1]);
    return '';
  }
  // Compatibilidad con Date/Timestamp históricos; los ingresos nuevos son YYYY-MM-DD.
  return fechaInstanteChile(valor);
}

export function fechaRecepcionRegistrada(registro: RegistroFechas): string {
  const valor = registro.fechaRecepcion;
  const faltaRecepcion = valor == null || (typeof valor === 'string' && !valor.trim());
  // Solo fechaDeclarada es un respaldo legado. Nunca se copia la fecha de creación.
  return normalizarFechaRecepcion(faltaRecepcion ? registro.fechaDeclarada : valor);
}

export function fechaCreacionRegistrada(registro: RegistroFechas): string {
  const valor = registro.fechaCreacion;
  if (typeof valor === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(valor)) return fechaCivilValida(valor);
  return fechaInstanteChile(valor);
}

export function formatearFechaItd(iso: string, separador = '-'): string {
  return iso ? iso.split('-').reverse().join(separador) : 'Sin fecha registrada';
}

/** Los dos espacios del documento se construyen por separado desde el mismo registro. */
export function fechasDocumentoItd(registro: RegistroFechas) {
  return {
    fechaItd: formatearFechaItd(fechaCreacionRegistrada(registro)),
    fechaRecepcion: formatearFechaItd(fechaRecepcionRegistrada(registro))
  };
}
