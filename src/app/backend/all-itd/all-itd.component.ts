import { ApplicationRef, ChangeDetectorRef, Component, NgZone, OnInit } from '@angular/core';
import { MenuController } from '@ionic/angular';
import { Router } from '@angular/router';

import {
  EstadoGestionItd,
  HistorialItd,
  Itd
} from 'src/app/models/itd.model';
import { FirestoreService } from 'src/app/services/firestore.service';
import { FirebaseauthService } from 'src/app/services/firebaseauth.service';
import { GestionItdService } from 'src/app/services/gestion-itd.service';
import { fechaCreacionRegistrada, fechaRecepcionRegistrada, fechasDocumentoItd, formatearFechaItd } from 'src/app/utils/fechas-itd';

type ItdListado = Itd & {
  ultimaGestion?: HistorialItd;
};

@Component({
  selector: 'app-all-itd',
  templateUrl: './all-itd.component.html',
  styleUrls: ['./all-itd.component.scss']
})
export class AllItdComponent implements OnInit {
  searchTerm = '';
  itds: ItdListado[] = [];
  itdsFiltrados: ItdListado[] = [];
  cargando = false;
  guardandoGestion = false;
  descargandoItdId: string | null = null;
  editandoItdId: string | null = null;
  modoSeleccion = false;
  seleccionadosIds = new Set<string>();
  private readonly claveSeleccionStorage = 'newinsumo_itd_seleccionados';
  totalRegistros = 0;
  totalSeleccionados = 0;
  ordenActual: 'folio-asc' | 'folio-desc' | 'fecha-asc' | 'fecha-desc' = 'folio-desc';

  gestionForm: {
    observacion: string;
    compensacion: number;
    estadoGestion: EstadoGestionItd;
  } = this.formularioVacio();

  constructor(
    public menucontroller: MenuController,
    private router: Router,
    private firestoreService: FirestoreService,
    private gestionItdService: GestionItdService,
    private firebaseAuth: FirebaseauthService,
    private changeDetector: ChangeDetectorRef,
    private ngZone: NgZone,
    private appRef: ApplicationRef
  ) {}

  ngOnInit(): void {}

  // Ionic mantiene algunas páginas en caché; al volver al listado se consultan nuevamente los datos.
  async ionViewWillEnter(): Promise<void> {
    await this.cargarITDs();
  }

  async cargarITDs(): Promise<boolean> {
    if (this.cargando) return false;
    this.cargando = true;

    try {
      const [registros, gestiones] = await Promise.all([
        this.firestoreService.getCollectionActualizada<Itd>('itds'),
        this.gestionItdService.getAllActualizado()
      ]);

      const ultimaGestionPorItd = new Map<string, HistorialItd>();

      gestiones
        .map(gestion => ({
          ...gestion,
          fechaGestion: this.convertirFecha(gestion.fechaGestion)
        }))
        .sort((a, b) => b.fechaGestion.getTime() - a.fechaGestion.getTime())
        .forEach(gestion => {
          if (!ultimaGestionPorItd.has(gestion.itdId)) {
            ultimaGestionPorItd.set(gestion.itdId, gestion);
          }
        });

      this.ngZone.run(() => {
        this.itds = registros
          .map(itd => ({
            ...itd,
            ultimaGestion: ultimaGestionPorItd.get(itd.id)
          }))
          .sort((a, b) => Number(b.folio) - Number(a.folio));
        this.restaurarSeleccionGuardada();
        this.actualizarContadores();
        this.ordenarRegistros();
        this.filterProperties();
        this.changeDetector.detectChanges();
      });
      return true;
    } catch (error) {
      console.error('Error al cargar los ITD:', error);
      alert('No fue posible actualizar el registro de ITD. Se mantienen los datos disponibles.');
      return false;
    } finally {
      this.ngZone.run(() => {
        this.cargando = false;
        this.actualizarContadores();
        this.changeDetector.markForCheck();
        this.appRef.tick();
      });
    }
  }

  filterProperties(): void {
    const termino = this.searchTerm.trim().toLowerCase();

    this.itdsFiltrados = this.itds.filter(itd => {
      const coincideTexto = !termino || (
      String(itd.folio).toLowerCase().includes(termino) ||
      (itd.sellerNombre || '').toLowerCase().includes(termino) ||
      String(itd.documento ?? '').toLowerCase().includes(termino) ||
      (!String(itd.documento ?? '').trim() && 'documento pendiente'.includes(termino)) ||
      (itd.ocPedido || '').toLowerCase().includes(termino) ||
      (itd.numeroSeguimiento || '').toLowerCase().includes(termino) ||
      (itd.productos || []).some(producto =>
        (producto.sku || '').toLowerCase().includes(termino) ||
        (producto.descripcion || '').toLowerCase().includes(termino)
      ));
      return coincideTexto;
    });
    this.actualizarContadores();
    this.changeDetector.detectChanges();
  }

  abrirGestion(itd: ItdListado): void {
    if (this.editandoItdId === itd.id) {
      this.cancelarGestion();
      return;
    }

    this.editandoItdId = itd.id;
    this.gestionForm = {
      observacion: itd.ultimaGestion?.observacion || '',
      compensacion: Number(itd.ultimaGestion?.compensacion ?? 0),
      estadoGestion: itd.ultimaGestion?.estadoGestion || 'ABIERTO'
    };
  }

  cancelarGestion(): void {
    this.editandoItdId = null;
    this.gestionForm = this.formularioVacio();
  }

  async guardarGestion(itd: ItdListado): Promise<void> {
    if (this.guardandoGestion || this.cargando) return;
    const compensacion = Number(this.gestionForm.compensacion);

    if (!Number.isFinite(compensacion) || compensacion < 0 || compensacion > 100) {
      alert('La compensación debe ser un valor entre 0 y 100.');
      return;
    }

    this.guardandoGestion = true;

    try {
      const usuario = await this.firebaseAuth.auth.currentUser;
      const gestion: HistorialItd = {
        id: '',
        itdId: itd.id,
        fechaGestion: new Date(),
        observacion: this.gestionForm.observacion.trim(),
        compensacion,
        estadoGestion: this.gestionForm.estadoGestion,
        responsableGestion: usuario?.email || 'Usuario',
        cargoGestion: ''
      };
      await this.gestionItdService.create(gestion);

      this.ngZone.run(() => {
        this.itds = this.itds.map(registro => registro.id === itd.id ? { ...registro, ultimaGestion: gestion } : registro);
        this.cancelarGestion();
        this.filterProperties();
      });
      const actualizado = await this.cargarITDs();
      alert(actualizado ? 'La gestión del ITD se guardó correctamente.' : 'La gestión se guardó; no fue posible volver a consultar el listado. Se muestra el cambio confirmado.');
    } catch (error) {
      console.error('Error al guardar la gestión del ITD:', error);
      alert('No fue posible guardar la gestión. Inténtalo nuevamente.');
    } finally {
      this.guardandoGestion = false;
    }
  }

  itdConEvidenciaAbiertaId: string | null = null;

  toggleEvidencias(itd: ItdListado): void {
    this.itdConEvidenciaAbiertaId = this.itdConEvidenciaAbiertaId === itd.id ? null : itd.id;
  }

  esVideo(referencia: string): boolean {
    const ruta = decodeURIComponent((referencia || '').split('?')[0]).toLowerCase();
    return /\.(mp4|webm|mov|m4v|ogg|3gp)$/.test(ruta);
  }

  estadoGestion(itd: ItdListado): EstadoGestionItd {
    return itd.ultimaGestion?.estadoGestion || 'ABIERTO';
  }

  editarITD(itd: ItdListado): void {
    this.router.navigate(['/set-itd'], { queryParams: { editar: itd.id } });
  }

  goPerfil(): void {
    this.router.navigate(['perfil']);
  }

  openMenu(): void {
    this.menucontroller.toggle('principal');
  }

  verITD(itd: ItdListado): void {
    this.abrirGestion(itd);
  }

  private formularioVacio(): {
    observacion: string;
    compensacion: number;
    estadoGestion: EstadoGestionItd;
  } {
    return {
      observacion: '',
      compensacion: 0,
      estadoGestion: 'ABIERTO'
    };
  }

  private convertirFecha(fecha: any): Date {
    if (fecha && typeof fecha.toDate === 'function') {
      return fecha.toDate();
    }
    return fecha instanceof Date ? fecha : new Date(fecha || 0);
  }

  fechaItd(itd: Itd): string {
    return formatearFechaItd(fechaCreacionRegistrada(itd), '/');
  }

  fechaGestion(itd: ItdListado): string {
    if (!itd.ultimaGestion?.fechaGestion) return 'Sin fecha registrada';
    return this.convertirFecha(itd.ultimaGestion.fechaGestion).toLocaleString('es-CL', {
      day: '2-digit', month: '2-digit', year: 'numeric',
      hour: '2-digit', minute: '2-digit'
    });
  }

  fechaRecepcion(itd: Itd): string {
    return formatearFechaItd(fechaRecepcionRegistrada(itd), '/');
  }


  toggleModoSeleccion(): void {
    this.modoSeleccion = !this.modoSeleccion;
    if (!this.modoSeleccion) this.limpiarSeleccion();
  }

  estaSeleccionado(itd: Itd): boolean {
    return this.seleccionadosIds.has(itd.id);
  }

  todosVisiblesSeleccionados(): boolean {
    return this.itdsFiltrados.length > 0 &&
      this.itdsFiltrados.every(itd => this.seleccionadosIds.has(itd.id));
  }

  private restaurarSeleccionGuardada(): void {
    try {
      const guardados = JSON.parse(localStorage.getItem(this.claveSeleccionStorage) || '[]');
      const idsValidos = new Set(this.itds.map(itd => itd.id));
      this.seleccionadosIds = new Set<string>(
        Array.isArray(guardados)
          ? guardados.filter((id: unknown): id is string => typeof id === 'string' && idsValidos.has(id))
          : []
      );
      this.modoSeleccion = this.seleccionadosIds.size > 0;
      this.guardarSeleccion();
    } catch (error) {
      console.warn('No fue posible restaurar la selección de ITD:', error);
      this.seleccionadosIds = new Set<string>();
      this.modoSeleccion = false;
    }
  }

  private guardarSeleccion(): void {
    try {
      localStorage.setItem(this.claveSeleccionStorage, JSON.stringify(Array.from(this.seleccionadosIds)));
    } catch (error) {
      console.warn('No fue posible guardar la selección de ITD:', error);
    }
  }

  contarSeleccionadosEnLista(): number {
    return this.itdsFiltrados.filter(itd => this.seleccionadosIds.has(itd.id)).length;
  }

  private actualizarContadores(): void {
    this.totalRegistros = this.itds.length;
    this.totalSeleccionados = this.seleccionadosIds.size;
  }

  cambiarSeleccionVisibles(marcado: boolean): void {
    this.itdsFiltrados.forEach(itd => {
      if (marcado) this.seleccionadosIds.add(itd.id);
      else this.seleccionadosIds.delete(itd.id);
    });
    this.seleccionadosIds = new Set(this.seleccionadosIds);
    this.guardarSeleccion();
    this.actualizarContadores();
    this.changeDetector.detectChanges();
  }

  cambiarSeleccion(itd: Itd, marcado: boolean): void {
    if (marcado) this.seleccionadosIds.add(itd.id);
    else this.seleccionadosIds.delete(itd.id);
    this.seleccionadosIds = new Set(this.seleccionadosIds);
    this.guardarSeleccion();
    this.actualizarContadores();
    this.changeDetector.detectChanges();
  }

  limpiarSeleccion(): void {
    this.seleccionadosIds.clear();
    this.seleccionadosIds = new Set<string>();
    this.guardarSeleccion();
    this.actualizarContadores();
    this.changeDetector.detectChanges();
  }

  ordenarPor(campo: 'folio' | 'fecha'): void {
    if (campo === 'folio') {
      this.ordenActual = this.ordenActual === 'folio-asc' ? 'folio-desc' : 'folio-asc';
    } else {
      this.ordenActual = this.ordenActual === 'fecha-asc' ? 'fecha-desc' : 'fecha-asc';
    }
    this.ordenarRegistros();
    this.filterProperties();
  }

  private ordenarRegistros(): void {
    const ascendente = this.ordenActual.endsWith('asc');
    this.itds.sort((a, b) => {
      const diferencia = this.ordenActual.startsWith('folio')
        ? Number(a.folio) - Number(b.folio)
        : (Date.parse(fechaRecepcionRegistrada(a)) || 0) - (Date.parse(fechaRecepcionRegistrada(b)) || 0);
      return ascendente ? diferencia : -diferencia;
    });
  }

  exportarExcel(): void {
    const registros = this.seleccionadosIds.size
      ? this.itds.filter(itd => this.seleccionadosIds.has(itd.id))
      : this.itdsFiltrados;

    if (!registros.length) {
      alert('No hay registros para exportar.');
      return;
    }

    const encabezados = ['Folio', 'Fecha ITD', 'Fecha de recepción', 'Seller', 'Código seller', 'Documento', 'OC/Pedido', 'Número seguimiento', 'SKU', 'Descripción producto', 'Cantidad', 'Estado producto', 'Observaciones gestión', 'Compensación (%)', 'Estado gestión', 'Responsable creación', 'Cargo creación', 'Detalle estado'];
    const filas: unknown[][] = [];
    registros.forEach(itd => {
      const productos = itd.productos?.length ? itd.productos : [null];
      productos.forEach(producto => {
        filas.push([
          itd.folio, this.fechaItd(itd), fechaRecepcionRegistrada(itd),
          itd.sellerNombre, itd.sellerCodigo ?? '', itd.documento, itd.ocPedido, itd.numeroSeguimiento,
          producto?.sku ?? '', producto?.descripcion ?? '', producto?.cantidad ?? '', producto?.estadoProducto ?? '',
          itd.ultimaGestion?.observacion || '', itd.ultimaGestion?.compensacion ?? '',
          itd.ultimaGestion?.estadoGestion || 'ABIERTO', itd.responsableCreacion, itd.cargoCreacion, itd.detalleEstado
        ]);
      });
    });
    const csv = [encabezados, ...filas].map(fila =>
      fila.map((valor: unknown) => '"' + String(valor ?? '').replace(/"/g, '""') + '"').join(';')
    ).join('\r\n');
    const blob = new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const enlace = document.createElement('a');
    enlace.href = url;
    enlace.download = 'listado_ITD_' + new Date().toISOString().slice(0, 10) + '.csv';
    enlace.click();
    URL.revokeObjectURL(url);
  }

  generarPDFSeleccionados(): void {
    const registros = this.itds.filter(itd => this.seleccionadosIds.has(itd.id));
    if (!registros.length) {
      alert('Selecciona al menos un ITD para generar el PDF consolidado.');
      return;
    }
    this.generarPDFMultiple(registros);
  }

  private async optimizarImagenParaPdf(url: string): Promise<string> {
    try {
      const respuesta = await fetch(url);
      if (!respuesta.ok) return url;
      const blob = await respuesta.blob();
      if (!blob.type.startsWith('image/')) return url;

      const imagen = await createImageBitmap(blob);
      const maxLado = 1600;
      const escala = Math.min(1, maxLado / Math.max(imagen.width, imagen.height));
      const ancho = Math.max(1, Math.round(imagen.width * escala));
      const alto = Math.max(1, Math.round(imagen.height * escala));
      const canvas = document.createElement('canvas');
      canvas.width = ancho;
      canvas.height = alto;
      const contexto = canvas.getContext('2d');
      if (!contexto) {
        imagen.close();
        return url;
      }
      contexto.drawImage(imagen, 0, 0, ancho, alto);
      imagen.close();

      const comprimido = await new Promise<Blob | null>(resolve =>
        canvas.toBlob(resolve, 'image/jpeg', 0.76)
      );
      if (!comprimido || comprimido.size >= blob.size) return url;

      return await new Promise<string>((resolve, reject) => {
        const lector = new FileReader();
        lector.onload = () => resolve(String(lector.result));
        lector.onerror = () => reject(lector.error);
        lector.readAsDataURL(comprimido);
      });
    } catch (error) {
      console.warn('No se pudo optimizar una imagen para el PDF; se usará el original:', error);
      return url;
    }
  }

  private async prepararImagenesPdf(urls: string[]): Promise<string[]> {
    return Promise.all(urls.map(url => this.optimizarImagenParaPdf(url)));
  }

  private async generarPDFMultiple(registros: ItdListado[]): Promise<void> {
    const ventana = window.open('', '_blank');
    if (!ventana) {
      alert('El navegador bloqueó la ventana del informe. Permite las ventanas emergentes e inténtalo nuevamente.');
      return;
    }
    const escapar = (valor: unknown): string => String(valor ?? '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
    // Volver a leer cada documento antes de imprimir; el listado puede estar desactualizado.
    let actualizados: Itd[];
    try {
      actualizados = await Promise.all(registros.map(registro => this.obtenerItdParaPdf(registro.id)));
    } catch (error) {
      console.error('No fue posible verificar los ITD seleccionados:', error);
      ventana.close();
      alert('No fue posible consultar los ITD actualizados. Intenta nuevamente antes de generar el informe.');
      return;
    }
    const paginas = await Promise.all(actualizados.map(async (itd, indice) => {
      const fechas = fechasDocumentoItd(itd);
      const filas = (itd.productos || []).map(producto =>
        '<tr><td>' + escapar(producto.sku) + '</td><td>' + escapar(producto.descripcion) + '</td><td>' + escapar(producto.cantidad) + '</td><td>' + escapar(itd.documento) + '</td><td>' + escapar(itd.ocPedido) + '</td><td>' + escapar(itd.numeroSeguimiento) + '</td><td>' + escapar(producto.estadoProducto) + '</td></tr>'
      ).join('');
      const fotosOriginales = (itd.fotos || []).filter(url => typeof url === 'string' && (url.indexOf('https://') === 0 || url.indexOf('http://') === 0) && !this.esVideo(url));
      const fotos = await this.prepararImagenesPdf(fotosOriginales);
      const galeria = fotos.length ? '<section class="galeria">' + fotos.map((url, i) => '<figure><img src="' + escapar(url) + '" alt="Fotografía ' + (i + 1) + '"></figure>').join('') + '</section>' : '';
      return '<section class="informe ' + (indice ? 'salto-pagina' : '') + '">' +
        '<header class="empresa-header"><div class="identidad-empresa"><img src="assets/imgs/logo-alcazar.webp" alt="Alcázar"><div><strong>Comercial Coyahue SpA</strong><span>RUT: 78.644.350-4</span><small>Marca: Alcázar</small></div></div><div class="datos-itd"><span>Fecha ITD: ' + escapar(fechas.fechaItd) + '</span><strong>Folio: ' + escapar(String(itd.folio).padStart(4, '0')) + '</strong></div></header>' +
        '<p><strong>Atención a ' + escapar(itd.sellerNombre) + '</strong></p><h1>Informe de recepción de producto</h1>' +
        '<p>Fecha de recepción: ' + escapar(fechas.fechaRecepcion) + '</p>' +
        '<table><thead><tr><th>SKU</th><th>Descripción</th><th>Cantidad</th><th>Documento</th><th>OC / Pedido</th><th>N.º Seguimiento</th><th>Estado</th></tr></thead><tbody>' + filas + '</tbody></table>' +
        '<p>Esto corresponde a una devolución realizada por: <strong>' + escapar(itd.sellerNombre) + '</strong></p>' +
        '<h2>Detalle del estado</h2><p class="detalle">' + escapar(itd.detalleEstado || 'Sin detalle informado.') + '</p>' + galeria +
        '<div class="firma"><strong>' + escapar(itd.responsableCreacion) + '</strong><span>' + escapar(itd.cargoCreacion) + '</span></div></section>';
    }));
    ventana.document.open();
    ventana.document.write('<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><base href="' + window.location.origin + '/"><title>Informes ITD seleccionados</title><style>@page{size:A4;margin:12mm}*{box-sizing:border-box}body{font:10pt Arial;color:#171717;line-height:1.35}.empresa-header{display:flex;justify-content:space-between;align-items:center;gap:12px;padding-bottom:9px;border-bottom:1px solid #d8d8d8;margin-bottom:14px}.identidad-empresa{display:flex;align-items:center;gap:10px}.identidad-empresa img{display:block;width:105px;max-height:28px;object-fit:contain}.identidad-empresa strong,.identidad-empresa span,.identidad-empresa small{display:block}.identidad-empresa strong{font-size:10pt}.identidad-empresa span,.identidad-empresa small{font-size:8pt;color:#555}.datos-itd{text-align:right;font-size:9pt}.datos-itd span,.datos-itd strong{display:block}.informe{min-height:260mm}.salto-pagina{break-before:page;page-break-before:always}h1{font-size:17pt;margin:16px 0 12px}h2{font-size:12pt;margin-top:18px}table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:8pt}th,td{border:1px solid #555;padding:6px 5px;text-align:left;overflow-wrap:anywhere;vertical-align:top}th{background:#eee}.detalle{white-space:pre-wrap;overflow-wrap:anywhere}.galeria{display:grid;grid-template-columns:repeat(2,1fr);gap:5mm;margin-top:6mm}.galeria figure{height:72mm;margin:0;border:1px solid #ddd;display:flex;align-items:center;justify-content:center;padding:2mm;break-inside:avoid}.galeria img{max-width:100%;max-height:100%;object-fit:contain}.firma{margin-top:22mm;text-align:right}.firma strong,.firma span{display:block}tr{break-inside:avoid}</style></head><body>' + paginas.join('') + '</body></html>');
    ventana.document.close();
    const imprimir = (): void => {
      const imagenes = Array.from(ventana.document.images);
      Promise.all(imagenes.map(imagen => imagen.complete ? Promise.resolve() : new Promise<void>(resolve => { imagen.onload = () => resolve(); imagen.onerror = () => resolve(); }))).then(() => { ventana.focus(); ventana.print(); });
    };
    if (ventana.document.readyState === 'complete') imprimir(); else ventana.onload = imprimir;
  }

  private async obtenerItdParaPdf(id: string): Promise<Itd> {
    const registro = await this.firestoreService.getDocActualizado<Itd>('itds', id);
    if (!registro) throw new Error('No se encontró el ITD solicitado.');
    // No mezclar campos antiguos del listado con los del documento recién consultado.
    return { ...registro, id };
  }

  async generarPDF(itd: Itd, accion: 'imprimir' | 'descargar' = 'imprimir'): Promise<void> {
    if (accion === 'descargar' && this.descargandoItdId) return;
    if (accion === 'descargar') this.descargandoItdId = itd.id;

    // La impresión usa una ventana; la descarga se procesa en un iframe fuera de pantalla.
    const ventana = accion === 'imprimir' ? window.open('', '_blank') : null;
    if (accion === 'imprimir' && !ventana) {
      alert('El navegador bloqueó la ventana del informe. Permite las ventanas emergentes e inténtalo nuevamente.');
      return;
    }

    try {
      itd = await this.obtenerItdParaPdf(itd.id);
    } catch (error) {
      console.error('No fue posible verificar el ITD:', error);
      this.descargandoItdId = null;
      ventana?.close();
      alert('No fue posible consultar el ITD actualizado. Intenta nuevamente antes de generar el PDF.');
      return;
    }
    const fechas = fechasDocumentoItd(itd);
    const iframe = accion === 'descargar' ? document.createElement('iframe') : null;
    if (iframe) {
      iframe.setAttribute('aria-hidden', 'true');
      iframe.tabIndex = -1;
      // Mantener el iframe dentro del viewport para que html2canvas pueda medirlo
      // y capturarlo; se vuelve invisible y queda detrás de la aplicación.
      iframe.style.position = 'fixed';
      iframe.style.left = '0';
      iframe.style.top = '0';
      iframe.style.width = '794px';
      iframe.style.height = '1123px';
      iframe.style.border = '0';
      iframe.style.opacity = '0';
      iframe.style.pointerEvents = 'none';
      iframe.style.visibility = 'visible';
      iframe.style.zIndex = '-1';
      document.body.appendChild(iframe);
    }
    const documento = ventana ? ventana.document : iframe!.contentDocument!;


    const escapar = (valor: unknown): string =>
      String(valor ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');

     const estadoProducto = (estado: string): string => {
      switch (estado) {
        case 'BUEN_ESTADO': return 'Buen estado';
        case 'RECUPERABLE': return 'Recuperable';
        case 'MAL_ESTADO': return 'Mal estado';
        default: return 'Sin definir';
      }
    };

    const productos = (itd.productos || []).map(producto => `
      <tr>
        <td>${escapar(producto.sku)}</td>
        <td>${escapar(producto.descripcion)}</td>
        <td class="centrado">${escapar(producto.cantidad)}</td>
        <td>${escapar(itd.documento)}</td>
        <td>${escapar(itd.ocPedido)}</td>
        <td>${escapar(itd.numeroSeguimiento)}</td>
        <td>${escapar(estadoProducto(producto.estadoProducto))}</td>
      </tr>
    `).join('');

    const fotosOriginales = (itd.fotos || []).filter(url =>
      typeof url === 'string' && /^https?:\/\//i.test(url) && !this.esVideo(url)
    );
    const fotos = await this.prepararImagenesPdf(fotosOriginales);

    const crearGaleria = (imagenes: string[]): string => {
      if (!imagenes.length) return '';
      return `
        <section class="galeria">
          ${imagenes.map((url, index) => `
            <figure class="foto">
              <img src="${escapar(url)}" alt="Fotografía ${index + 1}">
            </figure>
          `).join('')}
        </section>
      `;
    };

    const paginasFotograficas: string[] = [];
    for (let i = 4; i < fotos.length; i += 4) {
      paginasFotograficas.push(`
        <section class="pagina-fotos">
          <h2>Registro fotográfico · ITD ${escapar(itd.folio)}</h2>
          ${crearGaleria(fotos.slice(i, i + 4))}
        </section>
      `);
    }

    documento.open();
    documento.write(`
      <!DOCTYPE html>
      <html lang="es">
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Informe de recepción · ITD ${escapar(itd.folio)}</title>
        <base href="${window.location.origin}/">
        <style>
          @page { size: A4; margin: 12mm; }
          * { box-sizing: border-box; }
          body { margin: 0; color: #171717; font-family: Arial, Helvetica, sans-serif; font-size: 10pt; line-height: 1.35; }
          h1 { margin: 16px 0 12px; font-size: 17pt; }
          h2 { margin: 18px 0 8px; font-size: 12pt; }
          .empresa-header { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding-bottom: 9px; border-bottom: 1px solid #d8d8d8; margin-bottom: 14px; }
          .identidad-empresa { display: flex; align-items: center; gap: 10px; }
          .identidad-empresa img { display: block; width: 105px; max-height: 28px; object-fit: contain; }
          .identidad-empresa strong, .identidad-empresa span, .identidad-empresa small { display: block; }
          .identidad-empresa strong { font-size: 10pt; }
          .identidad-empresa span, .identidad-empresa small { font-size: 8pt; color: #555; }
          .datos-itd { text-align: right; font-size: 9pt; }
          .datos-itd span, .datos-itd strong { display: block; }
          .destinatario { margin: 10px 0; font-weight: bold; }
          .fecha-recepcion { margin: 7px 0; }
          table { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 8pt; }
          th, td { border: 1px solid #555; padding: 6px 5px; text-align: left; overflow-wrap: anywhere; vertical-align: top; }
          th { background: #f0f0f0; font-weight: bold; }
          .centrado { text-align: center; }
          .devolucion { margin: 8px 0; }
          .detalle { margin-top: 8px; white-space: pre-wrap; overflow-wrap: anywhere; }
          .galeria { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 5mm; margin-top: 4mm; }
          .foto { height: 68mm; margin: 0; border: 1px solid #ddd; display: flex; align-items: center; justify-content: center; padding: 1.5mm; break-inside: avoid; }
          .foto img { display: block; max-width: 100%; max-height: 100%; object-fit: contain; }
          .pagina-fotos { break-before: page; page-break-before: always; }
          .pagina-fotos h2 { margin-top: 0; }
          .firma { margin-top: 8mm; text-align: right; break-inside: avoid; page-break-inside: avoid; }
          .firma strong, .firma span { display: block; }
          .pie { margin-top: 14mm; font-weight: bold; }
          tr, figure { break-inside: avoid; }
          @media screen { body { max-width: 210mm; min-height: 297mm; margin: 16px auto; padding: 12mm; box-shadow: 0 0 8px #bbb; } }
        </style>
      </head>
      <body>
        <header class="empresa-header">
          <div class="identidad-empresa">
            <img src="assets/imgs/logo-alcazar.webp" alt="Alcázar">
            <div>
              <strong>Comercial Coyahue SpA</strong>
              <span>RUT: 78.644.350-4</span>
              <small>Marca: Alcázar</small>
            </div>
          </div>
          <div class="datos-itd">
            <span>Fecha ITD: ${escapar(fechas.fechaItd)}</span>
            <strong>Folio: ${escapar(String(itd.folio).padStart(4, '0'))}</strong>
          </div>
        </header>
        <div class="destinatario">Atención a ${escapar(itd.sellerNombre)}</div>
        <h1>Informe de recepción de producto</h1>
        <p class="fecha-recepcion">Fecha de recepción: ${escapar(fechas.fechaRecepcion)}</p>
        <table>
          <thead><tr><th>SKU</th><th>Descripción</th><th>Cantidad</th><th>Documento</th><th>OC / Pedido</th><th>N.º Seguimiento</th><th>Obs.</th></tr></thead>
          <tbody>${productos}</tbody>
        </table>
        <p class="devolucion">Esto corresponde a una devolución realizada por: <strong>${escapar(itd.sellerNombre)}</strong></p>
        <section class="detalle"><h2>Detalle del estado</h2><p>${escapar(itd.detalleEstado || 'Sin detalle informado.')}</p></section>
        ${crearGaleria(fotos.slice(0, 4))}
        <div class="firma"><strong>${escapar(itd.responsableCreacion)}</strong><span>${escapar(itd.cargoCreacion)}</span></div>
        ${paginasFotograficas.join('')}
      </body>
      </html>
    `);
    documento.close();

    const procesarDocumento = async (): Promise<void> => {
      await new Promise<void>(resolve => setTimeout(resolve, 150));
      if (documento.fonts?.ready) await documento.fonts.ready;
      const imagenes = Array.from(documento.images);
      await Promise.all(imagenes.map(imagen => {
        if (imagen.complete) return Promise.resolve();
        return new Promise<void>(resolve => {
          imagen.onload = () => resolve();
          imagen.onerror = () => resolve();
        });
      }));

      if (accion === 'imprimir' && ventana) {
        ventana.focus();
        ventana.print();
        return;
      }

      try {
        await new Promise<void>(resolve =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
        );
        const modulo = await import('html2pdf.js');
        const html2pdf = (modulo as any).default || modulo;
        // Capturar un elemento normal del documento principal, no el body de otro iframe.
        const origen = documento.body;
        if (!origen || !origen.innerText.trim()) {
          throw new Error('El contenido del informe no está disponible.');
        }
        const contenido = document.createElement('div');
        contenido.className = 'itd-pdf-captura';
        contenido.style.cssText = 'display:block;width:186mm;height:auto;min-height:1px;background:white;color:#171717;font:10pt/1.35 Arial,Helvetica,sans-serif;';
        const estilos = document.createElement('style');
        const css = documento.querySelector('style')?.textContent || '';
        // Conservar las reglas del informe, limitadas al contenedor de captura.
        estilos.textContent = css.split('@media screen')[0].replace(/@page\s*\{[^}]*\}/g, '').replace(/([^{}]+)\{([^{}]*)\}/g, (_m, selectores: string, reglas: string) =>
          selectores.split(',').map(selector => {
            const limpio = selector.trim();
            return limpio === 'body' ? '.itd-pdf-captura' : '.itd-pdf-captura ' + limpio;
          }).join(', ') + ' {' + reglas + '}'
        );
        contenido.appendChild(estilos);
        Array.from(origen.children).forEach(nodo => contenido.appendChild(document.importNode(nodo, true)));
        Array.from(contenido.querySelectorAll('img')).forEach((img, indice) => {
          img.src = imagenes[indice]?.src || img.src;
        });

        const procesoPdf = html2pdf().set({
          margin: [12, 12, 12, 12],
          filename: 'ITD_' + String(itd.folio).padStart(4, '0') + '.pdf',
          image: { type: 'jpeg', quality: 0.94 },
          html2canvas: {
            scale: 2,
            useCORS: true,
            allowTaint: false,
            backgroundColor: '#ffffff',
            windowWidth: 794,
            windowHeight: 1123,
            scrollX: 0,
            scrollY: 0,
            logging: false
          },
          jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
          pagebreak: { mode: ['css', 'legacy'] }
        }).from(contenido);

        const captura = procesoPdf.toCanvas();
        const canvas = await captura.get('canvas');
        if (!canvas || canvas.width < 100 || canvas.height < 100) {
          const rect = contenido.getBoundingClientRect();
          throw new Error(
            'Captura vacía. Canvas: ' + (canvas ? canvas.width + 'x' + canvas.height : 'no creado') +
            '. Documento: ' + rect.width + 'x' + rect.height +
            '. Scroll: ' + contenido.scrollWidth + 'x' + contenido.scrollHeight +
            '. Texto: ' + (contenido.innerText || '').length + ' caracteres.'
          );
        }

        await captura.toPdf().save();
      } catch (error) {
        console.error('No fue posible descargar el PDF:', error);
        const detalle = error instanceof Error ? error.message : String(error || 'Error desconocido');
        alert('No se pudo generar el PDF: ' + detalle);
      } finally {
        this.descargandoItdId = null;
        iframe?.remove();
        ventana?.close();
      }
    };

    if (documento.readyState === 'complete') {
      await procesarDocumento();
    } else {
      documento.defaultView?.addEventListener('load', () => { void procesarDocumento(); }, { once: true });
    }
  }
}
