# Atmos — Aplicación del clima

Aplicación web responsiva para consultar el tiempo de ciudades de todo el mundo. Proyecto personal de portafolio Front-End desarrollado con **HTML5, CSS3 y JavaScript (ES6+)**, sin frameworks ni dependencias.

## Vista previa

Las capturas muestran **datos simulados para ilustrar la interfaz**; al ejecutar la aplicación, el navegador consulta la API real.

![Vista de escritorio de Atmos](tests/screenshots/preview-desktop.png)

[Ver captura móvil](tests/screenshots/preview-mobile.png)

## Funcionalidades

- Pronóstico actual de Cusco al entrar por primera vez; recuerda la última ciudad consultada.
- Búsqueda internacional con sugerencias y selección de localidades homónimas.
- Condiciones actuales: temperatura, sensación térmica, humedad, viento, probabilidad de precipitación durante la hora actual, máximas y mínimas.
- Pronóstico de **24 horas** y de los **5 días siguientes**.
- Conversión instantánea entre Celsius y Fahrenheit (sin otra petición a la API).
- Hasta seis ciudades favoritas y preferencias persistidas en `localStorage`.
- Botón «Usar mi ubicación», con solicitud de permiso y alternativa de búsqueda manual. No persiste las coordenadas GPS.
- Estados de carga, pantalla de error, reintentos y avisos comprensibles.
- Accesibilidad básica: etiquetas, navegación por teclado, estado de carga y mensajes accesibles.
- Layout adaptable a escritorio, tablet y móvil.

## Tecnologías

- HTML semántico
- CSS: Grid, Flexbox y media queries
- JavaScript: Fetch API, async/await, DOM, eventos, AbortController, localStorage, Geolocation API
- [Open-Meteo Weather Forecast API](https://open-meteo.com/en/docs) y [Geocoding API](https://open-meteo.com/en/docs/geocoding-api)

## Cómo ejecutarlo

1. Descomprime el proyecto.
2. Puedes abrir `index.html` para las búsquedas y los pronósticos, siempre que haya conexión a Internet.
3. **Para usar «Mi ubicación»**, abre la web en `https://` o en `http://localhost` (los navegadores restringen la geolocalización en contextos no seguros).

Para iniciar un servidor local con Python desde la carpeta del proyecto:

```bash
python -m http.server 8000
```

Luego abre `http://localhost:8000`.

Para publicarlo, súbelo a un repositorio público de GitHub y habilita **GitHub Pages** en `Settings → Pages → Deploy from a branch` con carpeta raíz (`/`).

## Estructura

```text
atmos/
├── index.html
├── assets/
│   └── favicon.svg
├── css/
│   └── styles.css
├── js/
│   └── app.js
├── tests/
│   └── test_app.py
└── README.md
```

## Datos y limitaciones

Los datos son pronósticos meteorológicos proporcionados por Open-Meteo, no observaciones garantizadas en tiempo real. La probabilidad de precipitación de la ficha principal se toma del pronóstico de la hora actual. Las estimaciones pueden cambiar y en algunos lugares pueden no estar disponibles ciertas variables.

La aplicación no requiere clave de API para **uso de portafolio no comercial**, dentro de los límites de Open-Meteo. La API gratuita no permite explotación comercial; revisa sus términos antes de añadir publicidad o usarla para clientes. La atribución a Open-Meteo (CC BY 4.0) aparece en el pie de página.

No hay backend ni cuentas. El navegador almacena únicamente ciudades seleccionadas, favoritos y preferencia de unidades; **no almacena coordenadas GPS obtenidas del dispositivo**. Las solicitudes de ubicación requieren permiso expreso.

## Atribución

Datos meteorológicos: [Open-Meteo](https://open-meteo.com/) · [Licencia CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Se realizan conversiones de unidades y traducciones de las condiciones al español en el navegador.

## Pruebas opcionales

`tests/test_app.py` usa **Playwright** y datos simulados (no consulta Internet) para verificar la interfaz, búsqueda, favoritos, conversión, permisos de ubicación, errores de red y versión móvil. Es independiente de la aplicación de producción.

```bash
pip install playwright
python -m playwright install chromium
python tests/test_app.py
```

Las capturas de muestra del repositorio contienen **datos de prueba simulados**, no datos meteorológicos actuales.
