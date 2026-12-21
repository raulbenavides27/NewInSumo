import { Component, NgZone, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Subscription } from 'rxjs';
import { normalizarSku } from 'src/app/utils/formulario';
import { FirestoreService } from 'src/app/services/firestore.service';

interface ProductoCatalogo {
  id?: string;
  sku: string;
  descripcion: string;
  bodega?: string;
  fechaCreacion?: Date;
}

@Component({
  selector: 'app-productos',
  templateUrl: './productos.component.html',
  styleUrls: ['./productos.component.scss']
})
export class ProductosComponent implements OnInit, OnDestroy {
  productos: ProductoCatalogo[] = [];
  sku = '';
  descripcion = '';
  bodega = '';
  cargando = false;
  guardando = false;
  mostrarFormulario = false;
  productoEditandoId: string | null = null;
  busqueda = '';
  mensaje = '';
  private paramsSub?: Subscription;

  constructor(private firestore: FirestoreService, private route: ActivatedRoute, private zone: NgZone) {}

  ngOnInit(): void {
    this.paramsSub = this.route.queryParamMap.subscribe(params => {
      const skuInicial = params.get('sku') || '';
      if (skuInicial) this.sku = skuInicial;
      this.mostrarFormulario = params.get('crear') === '1';
    });
  }

  async ionViewWillEnter(): Promise<void> { await this.cargarProductos(); }

  ngOnDestroy(): void { this.paramsSub?.unsubscribe(); }

  async cargarProductos(): Promise<void> {
    if (this.cargando) return;
    this.cargando = true;
    try {
      const productos = await this.firestore.getCollectionActualizada<ProductoCatalogo>('productos_catalogo');
      this.zone.run(() => { this.productos = productos.sort((a, b) => a.sku.localeCompare(b.sku)); });
    } catch (error) {
      console.error('Error al cargar catálogo:', error);
      alert('No fue posible actualizar el catálogo de productos.');
    } finally {
      this.zone.run(() => { this.cargando = false; });
    }
  }

  get productosFiltrados(): ProductoCatalogo[] {
    const termino = this.busqueda.trim().toLowerCase();
    return this.productos.filter(p => !termino || p.sku.toLowerCase().includes(termino) || p.descripcion.toLowerCase().includes(termino) || (p.bodega || '').toLowerCase().includes(termino));
  }

  nuevoProducto(): void {
    if (this.guardando) return;
    this.limpiarFormulario();
  }

  private limpiarFormulario(): void {
    this.sku = '';
    this.descripcion = '';
    this.bodega = '';
    this.productoEditandoId = null;
    this.mostrarFormulario = true;
  }

  editarProducto(producto: ProductoCatalogo): void {
    if (this.guardando) return;
    this.mensaje = '';
    this.sku = producto.sku;
    this.descripcion = producto.descripcion;
    this.bodega = producto.bodega || '';
    this.productoEditandoId = producto.id || null;
    this.mostrarFormulario = true;
  }

  async guardarProducto(): Promise<void> {
    if (this.guardando || this.cargando) return;
    this.mensaje = '';
    const sku = this.sku.trim();
    const descripcion = this.descripcion.trim();
    const bodega = this.bodega.trim();
    if (!sku || !descripcion) {
      alert('Ingresa el SKU y la descripción del producto.');
      return;
    }
    this.guardando = true;
    try {
      const catalogo = await this.firestore.getCollectionActualizada<ProductoCatalogo>('productos_catalogo');
      this.productos = catalogo.sort((a, b) => a.sku.localeCompare(b.sku));
      const existente = catalogo.find(p => normalizarSku(p.sku) === normalizarSku(sku) && p.id !== this.productoEditandoId);
      if (existente) {
        alert('Este SKU ya está registrado en el catálogo. Busca el producto existente o utiliza otro SKU.');
        return;
      }
      const id = this.productoEditandoId || this.firestore.getId();
      const anterior = catalogo.find(p => p.id === id);
      const producto: ProductoCatalogo = { ...anterior, id, sku, descripcion, bodega, fechaCreacion: anterior?.fechaCreacion || new Date() };
      if (this.productoEditandoId) {
        await this.firestore.updateDoc<ProductoCatalogo>({ sku, descripcion, bodega }, 'productos_catalogo', id);
      } else {
        await this.firestore.createDoc<ProductoCatalogo>(producto, 'productos_catalogo', id);
      }
      // Reflejar la escritura confirmada incluso si falla la actualización posterior.
      this.zone.run(() => {
        this.productos = [...this.productos.filter(p => p.id !== id), producto].sort((a, b) => a.sku.localeCompare(b.sku));
        this.limpiarFormulario();
        this.mensaje = 'Producto guardado correctamente. Puedes ingresar otro.';
      });
      await this.cargarProductos();
    } catch (error) {
      console.error('Error al guardar producto:', error);
      alert('No fue posible guardar el producto.');
    } finally {
      this.zone.run(() => { this.guardando = false; });
    }
  }
}