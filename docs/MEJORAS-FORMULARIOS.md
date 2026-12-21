# NewInSumo — Formularios, actualización y evidencias

Fecha: 21/12/2026. Cambios de desarrollo; no se modificaron datos históricos ni se desplegó a producción.

## Regla de experiencia de usuario

- Confirmar primero la escritura de Firestore. Durante una operación de guardado bloquear nuevas pulsaciones y no limpiar si falla.
- Alta de ITD: permanecer en el formulario, reiniciar datos, productos, evidencias, búsqueda de SKU y fecha de recepción; volver a consultar responsable y siguiente folio. No navegar al listado después del alta. Una corrección de un ITD existente conserva sus datos históricos y vuelve al listado.
- Catálogo de productos y Sellers: después de guardar, volver al formulario de alta limpio y mostrar los datos confirmados. No limpiar al producirse un error. Los controles de edición de perfiles y permisos conservan su contexto.
- Actualización tras acciones que modifican datos: reflejar la respuesta de escritura y consultar al servidor donde se usan listas puntuales (ITD, catálogo y Sellers); en administración mantener las suscripciones en vivo y actualizar el modelo tras confirmación. No recargar toda la página ni consultar Firestore en cada clic puramente visual. Si falla una lectura posterior a la escritura, informar que lo guardado quedó confirmado; no inducir a repetir el alta.
- La corrección de «Cordinador» a «Coordinador» es una normalización de presentación en perfil y administración y de ingreso en nuevos ITD. El administrador puede guardar el cargo correcto desde el perfil de cada usuario; no se migran automáticamente los documentos existentes ni se reescribe la firma histórica de ITD.

## Validación del SKU

El mensaje de búsqueda/existencia/error tiene una fila independiente debajo de los inputs SKU y Descripción. Se identifica el producto por su instancia y el código consultado para que una consulta tardía de una fila eliminada, modificada o limpiada no sobrescriba otra. Un texto escrito manualmente no se considera una coincidencia confirmada. Crear un artículo del catálogo en otra pestaña permite reconsultar el SKU pendiente al recuperar el foco.

## Pendiente: optimización de vídeos

Actualmente se permiten archivos de hasta 100 MB por evidencia; se carga el archivo seleccionado sin transcodificarlo. Evaluar una opción de reducción **antes de subir** (p. ej. MP4 compatible, máximo 720p, 24–30 fps, bitrate de vídeo orientativo 1,5–2,5 Mbps; ajustar tras medir la legibilidad), con comparación de tamaño y calidad, progreso de preparación y carga, compatibilidad Android, iOS y navegadores de escritorio. Evaluar una cola de carga posterior/reanudable, con estado pendiente/error; no dar por subida una evidencia mientras falte. Mantener el archivo original intacto; no reemplazarlo ni aceptar pérdida de detalle técnico sin elección explícita del usuario. No aplicar compresión ni cambiar el límite en este cambio.

## Pruebas de aceptación pendientes en web y móvil

- [ ] Abrir ITD nuevo con un usuario cuyo cargo histórico tenga la errata; verificar «Coordinador» y cargo correcto en un nuevo registro. Confirmar que las firmas antiguas no cambian.
- [ ] Consultar SKU registrado, no registrado, vacío y sin conexión; verificar el alineado de SKU y descripción al variar el estado. Escribir/cambiar/eliminar un SKU durante una consulta, y verificar que no se atribuye una respuesta anterior.
- [ ] Crear un producto desde el enlace del SKU no registrado; volver al formulario y comprobar que se consulta sin borrar los demás datos.
- [ ] Guardar un producto, Seller o ITD válido, observar formulario limpio, lista/folio actualizados y evitar doble pulsación durante el guardado. Simular error de escritura y comprobar que se conserva lo escrito.
- [ ] Guardar una gestión ITD, cambios de perfil/cargo y permisos, cambiar o cancelar estado de Seller; comprobar que los cambios confirmados se muestran sin refrescar manualmente.
- [ ] Simular fallo de lectura después de una escritura confirmada; no repetir el alta.
- [ ] Probar edición de ITD y vuelta al listado con datos actualizados, conservando sus datos de creación.

Pruebas unitarias de utilidades: `node --experimental-strip-types --test tests/formulario.test.mjs` (Node 22.18+). Compilar la app con la versión de Node utilizada por el proyecto y `npm run build`.

Limitaciones existentes: el correlativo ITD calculado como máximo + 1 no es una transacción de asignación concurrente, y la comprobación de SKU no es una restricción de unicidad transaccional. No se cambian reglas ni permisos de Firestore aquí; tratar la concurrencia entre dispositivos como una mejora independiente.
