import { Component, NgZone, OnDestroy, OnInit } from '@angular/core';
import { normalizarCargo } from 'src/app/utils/formulario';
import { AlertController } from '@ionic/angular';
import { Subscription } from 'rxjs';
import { Usuario, UsuarioRol, UsuarioEstado, PermisosPersonalizados, PermisoModulo, PermisoAccion, EstadoPermiso, PermisosSistema, RolPermisos } from 'src/app/models/usuario.model';
import { FirebaseauthService } from 'src/app/services/firebaseauth.service';
import { FirestoreService } from 'src/app/services/firestore.service';

@Component({
  selector: 'app-administracion',
  templateUrl: './administracion.component.html',
  styleUrls: ['./administracion.component.scss'],
})
export class AdministracionComponent implements OnInit, OnDestroy {
  usuarios: Usuario[] = [];
  vistaAdministracion: 'usuarios' | 'invitaciones' = 'usuarios';
  correoInvitacion = '';
  rolInvitacion: UsuarioRol = 'OPERADOR';
  vigenciaInvitacion = 48;
  permisosInvitacion: PermisosPersonalizados = {};
  borradoresInvitacion: { email: string; rol: UsuarioRol; horas: number; permisos: PermisosPersonalizados }[] = [];
  readonly rolesInvitacion: UsuarioRol[] = ['SUPERVISOR', 'OPERADOR', 'COMERCIAL'];

  permisoInvitacion(modulo: PermisoModulo, accion: PermisoAccion): EstadoPermiso {
    const valor = this.permisosInvitacion[modulo]?.[accion];
    return valor == null ? 'HEREDAR' : valor ? 'PERMITIR' : 'DENEGAR';
  }

  cambiarPermisoInvitacion(modulo: PermisoModulo, accion: PermisoAccion, estado: EstadoPermiso): void {
    this.permisosInvitacion = { ...this.permisosInvitacion, [modulo]: {
      ...this.permisosInvitacion[modulo], [accion]: estado === 'HEREDAR' ? null : estado === 'PERMITIR'
    } };
  }

  async prepararInvitacion(): Promise<void> {
    if (!this.accesoPermitido) return;
    const email = this.correoInvitacion.trim().toLowerCase();
    const horas = Number(this.vigenciaInvitacion);
    if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email) || !Number.isInteger(horas) || horas < 1 || horas > 720 || !this.rolesInvitacion.includes(this.rolInvitacion)) {
      await this.mostrarAlerta('Datos incompletos', 'Indica un correo válido, un rol permitido y una vigencia entre 1 y 720 horas.');
      return;
    }
    if (this.usuarios.some(u => (u.email || '').toLowerCase() === email)) {
      await this.mostrarAlerta('Usuario existente', 'Este correo ya está registrado.');
      return;
    }
    this.borradoresInvitacion = [...this.borradoresInvitacion.filter(i => i.email !== email), {
      email, rol: this.rolInvitacion, horas, permisos: JSON.parse(JSON.stringify(this.permisosInvitacion))
    }];
    this.correoInvitacion = '';
    this.permisosInvitacion = {};
  }
  usuarioActualUid = '';
  cargando = true;
  guardando = false;
  guardandoPermisos = false;
  accesoPermitido = false;
  usuarioEditando: Usuario | null = null;
  vistaPermisos: 'rol' | 'usuario' = 'rol';
  rolSeleccionado: UsuarioRol = 'ADMIN';
  usuarioPermisosUid = '';
  permisosRolEditando: PermisosSistema = this.crearPermisosVacios();
  permisosUsuarioEditando: PermisosPersonalizados = {};

  private usuariosSub?: Subscription;
  private rolesSub?: Subscription;
  private perfilSub?: Subscription;

  readonly roles: UsuarioRol[] = ['ADMIN', 'SUPERVISOR', 'OPERADOR', 'COMERCIAL'];
  readonly estados: UsuarioEstado[] = ['ACTIVO', 'INACTIVO'];
  readonly areas = ['Logística', 'Comercial', 'Administrativo', 'Operacional'];
  readonly modulos: { key: PermisoModulo; label: string }[] = [
    { key: 'itd', label: 'ITD' },
    { key: 'vendedores', label: 'Vendedores' },
    { key: 'usuarios', label: 'Usuarios' },
    { key: 'administracion', label: 'Administración' },
  ];
  readonly acciones: { key: PermisoAccion; label: string }[] = [
    { key: 'ver', label: 'Ver' },
    { key: 'crear', label: 'Crear' },
    { key: 'editar', label: 'Editar' },
    { key: 'eliminar', label: 'Eliminar' },
  ];

  private rolesConfigurados: RolPermisos[] = [];

  constructor(
    private auth: FirebaseauthService,
    private firestore: FirestoreService,
    private alertController: AlertController,
    private zone: NgZone
  ) {}

  async ngOnInit(): Promise<void> {
    this.usuarioActualUid = (await this.auth.getUid()) || '';
    if (!this.usuarioActualUid) {
      this.cargando = false;
      return;
    }

    this.perfilSub = this.firestore.getDoc<Usuario>('usuarios', this.usuarioActualUid).subscribe(perfil => {
      this.accesoPermitido = perfil?.rol === 'ADMIN' && perfil.estado === 'ACTIVO';
      if (this.accesoPermitido && !this.usuariosSub) {
        this.cargarUsuarios();
        this.cargarRolesConfigurados();
      } else if (!this.accesoPermitido) {
        this.cargando = false;
      }
    });
  }

  private cargarUsuarios(): void {
    this.usuariosSub = this.firestore.getCollection<Usuario>('usuarios')
      .subscribe(usuarios => this.zone.run(() => {
        this.usuarios = usuarios.map(usuario => ({ ...usuario, cargo: normalizarCargo(usuario.cargo) }))
          .sort((a, b) => (a.nombre || '').localeCompare(b.nombre || ''));
        if (this.usuarioPermisosUid) {
          const usuario = this.usuarios.find(item => item.uid === this.usuarioPermisosUid);
          this.permisosUsuarioEditando = usuario?.permisosPersonalizados
            ? { ...usuario.permisosPersonalizados }
            : {};
        }
        this.cargando = false;
      }), error => {
        console.error('No fue posible cargar usuarios:', error);
        this.cargando = false;
      });
  }

  private cargarRolesConfigurados(): void {
    this.rolesSub = this.firestore.getCollection<RolPermisos>('roles')
      .subscribe(roles => this.zone.run(() => {
        this.rolesConfigurados = roles;
        this.cargarPermisosRol(this.rolSeleccionado);
      }), error => {
        console.error('No fue posible cargar la configuración de roles:', error);
      });
  }

  editar(usuario: Usuario): void {
    this.usuarioEditando = { ...usuario, cargo: normalizarCargo(usuario.cargo) };
  }

  cancelarEdicion(): void {
    this.usuarioEditando = null;
  }

  cargarPermisosRol(rol: UsuarioRol): void {
    this.rolSeleccionado = rol;
    const configuracion = this.rolesConfigurados.find(item => item.nombre === rol);
    this.permisosRolEditando = configuracion?.permisos
      ? this.copiarPermisos(configuracion.permisos)
      : this.crearPermisosVacios();
  }

  cambiarPermisoRol(modulo: PermisoModulo, accion: PermisoAccion, habilitado: boolean): void {
    this.permisosRolEditando[modulo][accion] = habilitado;
  }

  async guardarPermisosRol(): Promise<void> {
    if (this.guardandoPermisos) return;
    this.guardandoPermisos = true;
    const configuracion: RolPermisos = {
      nombre: this.rolSeleccionado,
      permisos: this.copiarPermisos(this.permisosRolEditando),
      actualizadoEn: new Date().toISOString(),
    };

    try {
      const existente = this.rolesConfigurados.find(item => item.nombre === this.rolSeleccionado);
      if (existente) {
        await this.firestore.updateDoc<RolPermisos>(
          { permisos: configuracion.permisos, actualizadoEn: configuracion.actualizadoEn },
          'roles',
          existente.id || this.rolSeleccionado
        );
      } else {
        await this.firestore.createDoc<RolPermisos>(
          configuracion,
          'roles',
          this.rolSeleccionado
        );
      }
      this.zone.run(() => {
        const guardado = { ...configuracion, id: existente?.id || configuracion.nombre };
        this.rolesConfigurados = [...this.rolesConfigurados.filter(item => item.nombre !== configuracion.nombre), guardado];
        if (this.rolSeleccionado === configuracion.nombre) this.cargarPermisosRol(configuracion.nombre);
      });
      await this.mostrarAlerta('Permisos guardados', 'La configuración del rol fue actualizada.');
    } catch (error) {
      console.error('Error guardando permisos del rol:', error);
      await this.mostrarAlerta('Error', 'No fue posible guardar los permisos del rol.');
    } finally {
      this.guardandoPermisos = false;
    }
  }

  cargarPermisosUsuario(uid: string): void {
    this.usuarioPermisosUid = uid;
    const usuario = this.usuarios.find(item => item.uid === uid);
    this.permisosUsuarioEditando = usuario?.permisosPersonalizados
      ? { ...usuario.permisosPersonalizados }
      : {};
  }

  obtenerPermisoUsuario(modulo: PermisoModulo, accion: PermisoAccion): EstadoPermiso {
    const valor = this.permisosUsuarioEditando[modulo]?.[accion];
    if (valor === undefined || valor === null) return 'HEREDAR';
    return valor ? 'PERMITIR' : 'DENEGAR';
  }

  cambiarPermisoUsuario(modulo: PermisoModulo, accion: PermisoAccion, estado: EstadoPermiso): void {
    const permisosModulo = { ...(this.permisosUsuarioEditando[modulo] || {}) };
    permisosModulo[accion] = estado === 'HEREDAR' ? null : estado === 'PERMITIR';
    this.permisosUsuarioEditando = {
      ...this.permisosUsuarioEditando,
      [modulo]: permisosModulo,
    };
  }

  async guardarPermisosUsuario(): Promise<void> {
    if (!this.usuarioPermisosUid || this.guardandoPermisos) return;
    this.guardandoPermisos = true;
    try {
      const uid = this.usuarioPermisosUid;
      const permisos = JSON.parse(JSON.stringify(this.permisosUsuarioEditando)) as PermisosPersonalizados;
      await this.firestore.updateDoc<Usuario>(
        { permisosPersonalizados: permisos },
        'usuarios',
        uid
      );
      this.zone.run(() => {
        this.usuarios = this.usuarios.map(usuario => usuario.uid === uid ? { ...usuario, permisosPersonalizados: permisos } : usuario);
        if (this.usuarioPermisosUid === uid) this.cargarPermisosUsuario(uid);
      });
      await this.mostrarAlerta('Permisos guardados', 'Las excepciones individuales fueron actualizadas.');
    } catch (error) {
      console.error('Error guardando permisos del usuario:', error);
      await this.mostrarAlerta('Error', 'No fue posible guardar los permisos del usuario.');
    } finally {
      this.guardandoPermisos = false;
    }
  }

  async guardarCambios(): Promise<void> {
    if (!this.usuarioEditando || this.guardando) return;
    if (!this.usuarioEditando.cargo.trim() || !this.usuarioEditando.area.trim()) {
      await this.mostrarAlerta('Datos incompletos', 'Indica el cargo y el área del usuario.');
      return;
    }

    this.guardando = true;
    try {
      const { uid, rol, cargo, area, estado } = this.usuarioEditando;
      const cambios = { rol, cargo: normalizarCargo(cargo.trim()), area: area.trim(), estado };
      await this.firestore.updateDoc<Usuario>(cambios, 'usuarios', uid);
      this.zone.run(() => {
        this.usuarios = this.usuarios.map(usuario => usuario.uid === uid ? { ...usuario, ...cambios } : usuario);
        this.usuarioEditando = null;
      });
      await this.mostrarAlerta('Cambios guardados', 'El perfil del usuario fue actualizado.');
    } catch (error) {
      console.error('Error actualizando perfil:', error);
      await this.mostrarAlerta('Error', 'No fue posible actualizar el perfil.');
    } finally {
      this.guardando = false;
    }
  }

  private crearPermisosVacios(): PermisosSistema {
    return {
      itd: { ver: false, crear: false, editar: false, eliminar: false },
      vendedores: { ver: false, crear: false, editar: false, eliminar: false },
      usuarios: { ver: false, crear: false, editar: false, eliminar: false },
      administracion: { ver: false, crear: false, editar: false, eliminar: false },
    };
  }

  private copiarPermisos(permisos: PermisosSistema): PermisosSistema {
    return {
      itd: { ...permisos.itd },
      vendedores: { ...permisos.vendedores },
      usuarios: { ...permisos.usuarios },
      administracion: { ...permisos.administracion },
    };
  }

  private async mostrarAlerta(header: string, message: string): Promise<void> {
    const alert = await this.alertController.create({ header, message, buttons: ['OK'] });
    await alert.present();
  }

  ngOnDestroy(): void {
    this.usuariosSub?.unsubscribe();
    this.rolesSub?.unsubscribe();
    this.perfilSub?.unsubscribe();
  }
}
