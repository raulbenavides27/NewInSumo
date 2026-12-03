import { Component, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { FirestoreService } from 'src/app/services/firestore.service';

interface ProductoCatalogo {
  id?: string;
  sku: string;
  descripcion: string;
  fechaCreacion?: Date;
}

@Component({
  selector: 'app-productos',
  templateUrl: './productos.component.html',
  styleUrls: ['./productos.component.scss']
})
export class ProductosComponent implements OnInit {
  productos: ProductoCatalogo[] = [];
  sku = '';
  descripcion = '';
  cargando = false;
  guardando = false;
  mostrarFormulario = false;
  productoEditandoId: string | null = null;
  busqueda = '';

  constructor(private firestore: FirestoreService, private route: ActivatedRoute) {}

  async ngOnInit(): Promise<void> {
    this.route.queryParamMap.subscribe(params => {
      const skuInicial = params.get('sku') || '';
      if (skuInicial) this.sku = skuInicial;
      this.mostrarFormulario = params.get('crear') === '1';
    });
    await this.cargarProductos();
  }

  async cargarProductos(): Promise<void> {
    this.cargando = true;
    try {
      this.productos = await firstValueFrom(this.firestore.getCollection<ProductoCatalogo>('productos_catalogo'));
      this.productos.sort((a, b) => a.sku.localeCompare(b.sku));
    } catch (error) {
      console.error('Error al cargar catálogo:', error);
      alert('No fue posible cargar el catálogo de productos.');
    } finally {
      this.cargando = false;
    }
  }

  get productosFiltrados(): ProductoCatalogo[] {
    const termino = this.busqueda.trim().toLowerCase();
    return this.productos.filter(p => !termino || p.sku.toLowerCase().includes(termino) || p.descripcion.toLowerCase().includes(termino));
  }

  nuevoProducto(): void {
    this.sku = '';
    this.descripcion = '';
    this.productoEditandoId = null;
    this.mostrarFormulario = true;
  }

  editarProducto(producto: ProductoCatalogo): void {
    this.sku = producto.sku;
    this.descripcion = producto.descripcion;
    this.productoEditandoId = producto.id || null;
    this.mostrarFormulario = true;
  }

  async guardarProducto(): Promise<void> {
    const sku = this.sku.trim();
    const descripcion = this.descripcion.trim();
    if (!sku || !descripcion) {
      alert('Ingresa el SKU y la descripción del producto.');
      return;
    }
    if (this.guardando) return;
    this.guardando = true;
    try {
      const existente = this.productos.find(p => p.sku.trim().toLowerCase() === sku.toLowerCase() && p.id !== this.productoEditandoId);
      if (existente) {
        if (existente.descripcion !== descripcion) {
          await this.firestore.updateDoc<ProductoCatalogo>({ ...existente, descripcion }, 'productos_catalogo', existente.id!);
        } else {
          alert('Este SKU ya está registrado en el catálogo.');
          return;
        }
      } else if (this.productoEditandoId) {
        await this.firestore.updateDoc<ProductoCatalogo>({ sku, descripcion }, 'productos_catalogo', this.productoEditandoId);
      } else {
        const id = this.firestore.getId();
        await this.firestore.createDoc<ProductoCatalogo>({ id, sku, descripcion, fechaCreacion: new Date() }, 'productos_catalogo', id);
      }
      alert('Producto guardado correctamente.');
      this.mostrarFormulario = false;
      this.productoEditandoId = null;
      await this.cargarProductos();
    } catch (error) {
      console.error('Error al guardar producto:', error);
      alert('No fue posible guardar el producto.');
    } finally {
      this.guardando = false;
    }
  }
}