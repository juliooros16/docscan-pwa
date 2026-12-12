# DocScan — Escáner de Documentos PWA

Aplicación web progresiva (PWA) móvil y de escritorio para escanear documentos al estilo CamScanner, 100% en el navegador y sin subir archivos a servidores externos.

## Características

- **Captura e importación multipágina**: Cámara trasera en alta resolución (`facingMode: "environment"`), soporte de flash/linterna, cambio de cámara e importación de una o múltiples imágenes desde la galería.
- **Recorte y corrección de perspectiva**: Selector interactivo de 4 esquinas arrastrables con **lupa táctil 2.5×**, detección automática de bordes, rotación de 90° izquierda/derecha y transformación proyectiva (homografía + interpolación bilineal) en Canvas.
- **Filtros de escaneo (estilo CamScanner)**:
  - Original
  - **Color Mágico / Documento** (normalización de iluminación local para aclarar el fondo, eliminar sombras y resaltar texto/tintas)
  - Escala de grises mejorada
  - **Blanco y Negro puro** (umbralización adaptativa Bradley-Roth con imagen integral)
  - Controles rápidos de brillo y contraste en tiempo real
- **Exportación y gestión**:
  - Nombre editable del documento (con fecha y hora por defecto)
  - Exportación multipágina a **PDF** con selector de tamaño (**Carta**, **Oficio**, **A4**) usando `jsPDF`
  - Descarga individual o completa como imágenes **JPG**
  - Botón **Compartir** con **Web Share API** para enviar el PDF directo por WhatsApp o correo
  - **Historial local persistente** en **IndexedDB**
- **PWA instalable**: Incluye `manifest.json`, iconos PNG/SVG y Service Worker (`sw.js`) con soporte offline.

## Desarrollo local

```bash
npm install
npm run dev
```

## Compilación para producción

```bash
npm run build
```

## Despliegue en Render

Incluye `render.yaml` listo para desplegar como Static Site (`npm install && npm run build`, directorio `dist`).
