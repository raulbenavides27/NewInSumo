import { Component, NgZone, OnDestroy, OnInit } from '@angular/core';
import { Subscription } from 'rxjs';
import { AlertController } from '@ionic/angular';
import { Router } from '@angular/router';

import { Seller } from 'src/app/models/models';
import { SellerService } from 'src/app/services/seller.service';

@Component({
  selector: 'app-seller',
  templateUrl: './seller.component.html',
  styleUrls: ['./seller.component.scss'],
})
export class SellerComponent implements OnInit, OnDestroy {

  // ===========================
  // Propiedades
  // ===========================

  enableLista = true;
  enableNuevo = false;
  editando = false;
  guardando = false;
  cambiandoEstado = false;
  private sellersSub?: Subscription;

  searchTerm = '';

  sellers: Seller[] = [];

  newSeller: Seller = this.getSellerVacio();

  // ===========================
  // Constructor
  // ===========================

  constructor(
    private readonly sellerService: SellerService,
    private readonly alertController: AlertController,
    private readonly router: Router,
    private readonly zone: NgZone
  ) {}

  // ===========================
  // Lifecycle
  // ===========================

  ngOnInit(): void {

    this.cargarSellers();

  }

  ngOnDestroy(): void { this.sellersSub?.unsubscribe(); }

  // ===========================
  // Navegación
  // ===========================

  goPerfil(): void {

    this.router.navigate(['perfil']);

  }

  // ===========================
  // Métodos públicos
  // ===========================

  nuevoSeller(): void {
    if (this.guardando || this.cambiandoEstado) return;
    this.limpiarParaNuevo();
  }

  private limpiarParaNuevo(): void {
    this.editando = false;

    this.newSeller = this.getSellerVacio();

    this.enableLista = true;
    this.enableNuevo = true;

  }

  cancelar(): void {
    if (this.guardando || this.cambiandoEstado) return;
    this.enableLista = true;
    this.enableNuevo = false;

    this.editando = false;

    this.newSeller = this.getSellerVacio();

  }

  editarSeller(seller: Seller): void {
    if (this.guardando || this.cambiandoEstado) return;
    this.editando = true;

    this.newSeller = {
      ...seller
    };

    this.enableLista = true;
    this.enableNuevo = true;

  }

  async guardarSeller(): Promise<void> {
    if (this.guardando || this.cambiandoEstado) return;
    this.guardando = true;
    try {
      const seller = { ...this.newSeller };
      if (this.editando) {
        await this.sellerService.update(seller);
      } else {
        await this.sellerService.create(seller);
      }
      // Solo limpiar cuando se confirma la escritura.
      this.zone.run(() => this.limpiarParaNuevo());
      const actualizado = await this.actualizarListaTrasGuardar();
      await this.showMessage('Correcto', actualizado ? 'Seller guardado correctamente. Puedes ingresar otro.' : 'Seller guardado correctamente. No se pudo volver a consultar la lista, pero puedes ingresar otro.');
    } catch (error: any) {
      console.error(error);
      await this.showMessage('Error', error?.message ?? 'No fue posible guardar el Seller.');
    } finally {
      this.zone.run(() => { this.guardando = false; });
    }
  }

  async cambiarEstado(seller: Seller, evento: any): Promise<void> {
    const nuevoEstado = evento.detail.value as 'ACTIVO' | 'INACTIVO';
    // No mutar el modelo ni dejar un valor visual no confirmado en el selector.
    if (evento.target) evento.target.value = seller.estado;
    if (this.guardando || this.cambiandoEstado || nuevoEstado === seller.estado ||
        (nuevoEstado !== 'ACTIVO' && nuevoEstado !== 'INACTIVO')) return;
    this.cambiandoEstado = true;
    try {
      const alerta = await this.alertController.create({
        header: 'Confirmar',
        message: '¿Desea cambiar el estado del Seller?',
        buttons: [{ text: 'Cancelar', role: 'cancel' }, { text: 'Aceptar', role: 'confirm' }]
      });
      await alerta.present();
      const resultado = await alerta.onDidDismiss();
      if (resultado.role !== 'confirm') return;
      await this.sellerService.changeStatus(seller, nuevoEstado);
      this.zone.run(() => {
        this.sellers = this.sellers.map(item => item.id === seller.id ? { ...item, estado: nuevoEstado } : item);
      });
      if (!await this.actualizarListaTrasGuardar()) {
        await this.showMessage('Estado guardado', 'El cambio fue confirmado, pero no se pudo volver a consultar la lista.');
      }
    } catch (error) {
      console.error(error);
      await this.showMessage('Error', 'No fue posible cambiar el estado.');
    } finally {
      this.zone.run(() => { this.cambiandoEstado = false; });
    }
  }

  private async actualizarListaTrasGuardar(): Promise<boolean> {
    try {
      const sellers = await this.sellerService.getAllActualizado();
      this.zone.run(() => { this.sellers = sellers; });
      return true;
    } catch (error) {
      console.error('Error actualizando Sellers:', error);
      return false;
    }
  }

  // ===========================
  // Métodos privados
  // ===========================

  private cargarSellers(): void {

    this.sellersSub = this.sellerService
      .getAll()
      .subscribe({

        next: sellers => {

          this.zone.run(() => { this.sellers = sellers; });

        },

        error: async () => {

          await this.showMessage(
            'Error',
            'No fue posible cargar los Sellers.'
          );

        }

      });

  }

  private getSellerVacio(): Seller {

    return {

      id: '',

      nombre: '',

      codigo: null,

      observacion: '',

      estado: 'ACTIVO',

      fechaCreacion: new Date()

    };

  }

  private async showMessage(
    header: string,
    message: string
  ): Promise<void> {

    const alert = await this.alertController.create({

      header,

      message,

      buttons: ['Aceptar']

    });

    await alert.present();

  }

}