# Prompt para Figma — App de Informes para Electricista

> Copia y pega este prompt completo en Figma AI / Figma Make ("Genera un diseño a partir de este prompt"). Está redactado para que la IA de Figma entienda el dominio (informes de verificación eléctrica según normativa SEC/RIC chilena) y genere pantallas coherentes con datos reales del rubro.

---

## PROMPT

Diseña el frontend completo (responsive, mobile-first) de una **plataforma web para electricistas** que permite crear, editar y exportar **informes técnicos de verificación/inspección eléctrica** en formato Word y PDF. La app reemplaza el proceso manual actual (armar el informe en Word con fotos pegadas a mano) por un flujo guiado que minimiza el tiempo de redacción y permite tomar fotos directamente desde el sitio de trabajo (terreno), guardar el trabajo como borrador, y retomarlo después para editar texto o reemplazar imágenes.

### 1. Contexto de uso (para que el diseño sea realista)

El usuario es un instalador eléctrico clase A/B/D que visita terreno (casas, edificios, centros de salud, bodegas industriales) y redacta informes con esta estructura recurrente:

- **Portada**: nombre del proyecto, dirección, coordenadas UTM, comuna/ciudad, nombre del instalador, licencia/clase, empresa, RUT, mes/año.
- **Tabla de control**: fecha, preparado por, revisado por (con cargo "Instalador Eléctrico Clase D/B/A").
- **Índice** (en informes largos).
- **I. Generalidades**: normas y estándares aplicables (RIC, Decreto Supremo 8/2019), listado de instrumentos usados y su certificación de calibración (multímetro, medidor de resistencia de aislación, telurímetro, luxómetro, certificador Metrel, etc.).
- **II. Inspección inicial**: imagen de planta / emplazamiento + lista de observaciones en viñetas (hallazgos de incumplimiento normativo).
- **III. Trabajos realizados / Trabajos a realizar / Trabajos pendientes**: listas en viñetas, a veces agrupadas por sub-tema (Empalme, Alimentador y subalimentador, Tableros).
- **Esquema unilineal**: imagen/diagrama.
- **Cálculo justificativo**: imagen o tabla de cálculo de cargas.
- **IV. Pruebas y ensayos**: continuidad de conductores, resistencia de aislamiento, resistencia de puesta a tierra (valor medido en OHMS), impedancia de bucle de falla, verificación de diferenciales — cada uno con su metodología normativa y el valor numérico obtenido.
- **Informe fotográfico**: páginas en **grilla de 2 columnas** (a veces 2×2 o 1×2), cada celda con una foto y, debajo o al lado, un rótulo en mayúsculas describiendo qué muestra (ej. "TABLERO DE HABITACIONES / CAMBIO DE ALIMENTADORES", "SISTEMA PUESTA A TIERRA EN CÁMARA DE REGISTRO").
- Pie/encabezado repetido en cada página: "Informe Elaborado: [nombre] — Instalador Eléctrico 'Clase D'" y "INFORME FOTOGRÁFICO - REV. 00 – [fecha]".

Existen **3 tipos de informe** que la app debe soportar como plantillas distintas (seleccionables al crear uno nuevo):
1. **Informe de Verificación** (completo: generalidades + inspección + trabajos + pruebas).
2. **Informe Inicial / Técnico Detallado** (con índice, observaciones normativas citadas artículo por artículo, trabajos pendientes).
3. **Informe de Imágenes** (fotográfico puro: portada + fachada + grilla de fotos con rótulos, sin secciones normativas).

### 2. Dispositivos y contexto de captura

- **Mobile-first**: el electricista toma las fotos y llena observaciones parado en terreno, con guantes o manos sucias, a veces con mala señal. Prioriza botones grandes, poco texto por pantalla, cámara accesible en 1 toque, guardado automático de borrador.
- **Desktop/tablet**: se usa después, en oficina, para revisar, reordenar fotos, completar cálculos, y exportar el documento final.
- Breakpoints: 360–428px (mobile), 768px (tablet), 1280px+ (desktop).

### 3. Arquitectura de información / pantallas a diseñar

**A. Autenticación y perfil**
- Login / registro.
- Perfil del instalador: nombre, RUT, licencia SEC (clase A/B/D), empresa, dirección, email, logo/firma, instrumentos habituales con fecha de calibración (para autocompletar informes).

**B. Dashboard / Mis Informes**
- Lista de informes: tarjetas con estado (Borrador / En revisión / Finalizado / Exportado), nombre del proyecto, dirección, fecha, miniatura de foto de portada.
- Filtros por estado, tipo de informe, cliente, fecha.
- Botón flotante "+ Nuevo informe".
- Buscador.

**C. Nuevo informe — selección de plantilla**
- 3 cards: "Informe de Verificación", "Informe Inicial / Técnico", "Informe de Imágenes" (con ícono y descripción breve de cada una).

**D. Flujo de creación (wizard por pasos, con barra de progreso y guardado automático de borrador en cada paso)**
1. **Datos generales**: nombre del proyecto, dirección, comuna, ciudad, región, coordenadas UTM (con opción de capturar GPS automático), cliente, fecha, tipo de instalación (casa habitación, industrial, salud, etc.).
2. **Normas e instrumentos**: checklist de instrumentos (multifunción, medidor aislación, telurímetro, luxómetro, certificador) con campo de fecha de calibración; normativa aplicable (chips seleccionables: RIC 1, RIC 5, RIC 19, Decreto Supremo 8/2019, etc.).
3. **Inspección inicial**: captura/carga de foto de planta o emplazamiento + editor de observaciones tipo lista (agregar/quitar viñetas, reordenar por drag-and-drop, banco de frases frecuentes reutilizables).
4. **Trabajos** (realizados / a realizar / pendientes según plantilla): mismo editor de lista con viñetas, agrupable por subtítulos (ej. Empalme, Alimentador, Tableros).
5. **Esquema y cálculos**: subir imagen de esquema unilineal, subir imagen o tabla editable de cálculo justificativo de cargas.
6. **Pruebas y ensayos**: formulario estructurado por tipo de ensayo (continuidad, resistencia de aislación, resistencia de puesta a tierra, impedancia de bucle, diferenciales) con campo de valor medido + unidad (Ω, V, A) + metodología (texto prellenado editable) + adjuntar foto del instrumento con la lectura.
7. **Informe fotográfico**: la pantalla más importante — grilla tipo "collage" configurable (1, 2 o 4 fotos por fila), cada foto con:
   - Botón de cámara (abre cámara nativa) o subir desde galería.
   - Recorte/rotación básica.
   - Campo de rótulo/descripción (mayúsculas automáticas opcionales, como en los informes reales).
   - Reordenar por drag-and-drop.
   - Duplicar/eliminar.
8. **Revisión final**: vista previa tipo documento (fiel a cómo se verá el Word/PDF), con posibilidad de volver a cualquier paso a editar.

**E. Exportación**
- Modal/pantalla: elegir formato (Word / PDF), incluir o no índice, incluir o no portada con logo, nombre del archivo sugerido.
- Botón "Descargar" y "Compartir" (enviar por email/WhatsApp).
- Historial de exportaciones por informe (v1.0, v1.1… como se ve en los informes reales).

**F. Gestión de borradores**
- Indicador persistente de "Guardado automáticamente hace X min" en cada pantalla del wizard.
- Pantalla de borradores separada del dashboard principal, con opción de continuar donde quedó o descartar.

**G. Estado vacío / onboarding**
- Pantalla de bienvenida explicando el flujo en 3 pasos: "Completa datos → Toma fotos en terreno → Exporta tu informe".

### 4. Sistema de diseño

- **Estilo**: profesional, técnico, confiable — no "corporativo genérico". Debe transmitir precisión de ingeniería.
- **Paleta**: azul oscuro/petróleo como color primario (evoca los informes reales con acentos azules), un naranja/ámbar de acento para alertas normativas y CTAs de cámara (coherente con los tonos naranjos vistos en las fotos de los informes), grises neutros para fondos, verde para "cumple normativa"/OK y rojo para "no cumple"/observación crítica.
- **Tipografía**: sans-serif técnica y legible (ej. Inter o similar), jerarquía clara para títulos de sección tipo "I. GENERALIDADES", "II. INSPECCIÓN INICIAL".
- **Componentes clave a diseñar en el sistema**:
  - Input de coordenadas UTM con botón "usar mi ubicación".
  - Editor de lista de viñetas reordenable (para observaciones/trabajos).
  - Tarjeta de foto con rótulo editable (el componente más usado — replicar la lógica de "foto + caption" de los informes reales).
  - Formulario de ensayo eléctrico (campo valor + unidad + estado cumple/no cumple).
  - Barra de progreso de wizard (pasos 1 de 8, etc.).
  - Badge de estado de informe (Borrador/Revisión/Finalizado).
  - Toast/indicador de autoguardado.
  - Modal de exportación con selector de formato.
  - Vista previa de documento (simulando paginación A4/Carta).

### 5. Interacciones y estados a contemplar en el prototipo

- Captura de foto desde cámara del dispositivo (mobile) vs. drag-and-drop de archivos (desktop).
- Guardado de borrador automático cada vez que se completa un campo o se sale del wizard sin terminar.
- Estado offline: foto tomada en terreno sin señal, queda en cola y se sincroniza cuando vuelve la conexión (mostrar indicador "pendiente de sincronizar").
- Reordenar fotos y viñetas por arrastre.
- Vista previa en tiempo real del documento final mientras se edita.
- Validaciones suaves (no bloquear al usuario si falta un campo opcional, pero marcarlo como pendiente antes de exportar).

### 6. Entregables esperados de Figma

- Wireframes de baja fidelidad de las pantallas principales (A–G).
- Diseño de alta fidelidad responsive (mobile + desktop) de: Dashboard, Wizard completo (los 8 pasos), Vista previa/exportación.
- Design system (colores, tipografía, componentes) documentado como biblioteca reutilizable.
- Prototipo navegable del flujo: Login → Nuevo informe → Wizard completo → Exportar.

---

## Notas para ti (no forman parte del prompt de Figma)

- El paso **"Informe fotográfico"** (punto D.7) es el corazón del producto: es lo que más tiempo le ahorra al electricista, así que en el prototipo de Figma pide explícitamente variantes de esa pantalla (vacía, con 1 foto, con grilla completa) para no subestimarla al pasar a React.
- Cuando lo lleves a React, los tres tipos de plantilla (Verificación / Inicial / Imágenes) comparten casi todos los componentes — conviene modelarlos como un único schema de "secciones" configurable por tipo de informe, no como tres formularios separados.
- Si quieres, puedo generarte después el detalle de estructura de datos (JSON schema) para cada tipo de informe, o armar directamente el export a Word con la librería `docx` de Node replicando el formato exacto de tus informes actuales.