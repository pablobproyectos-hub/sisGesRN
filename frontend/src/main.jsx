import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { ProveedorSesion } from './lib/sesion';
import { ProveedorCarrito } from './lib/carrito';
import { ProveedorBolsa } from './lib/bolsa';
import '@fontsource-variable/playfair-display';
import '@fontsource-variable/playfair-display/wght-italic.css';
import '@fontsource-variable/montserrat';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import './estilos.css';
import './tienda.css';
import './tienda-zara.css';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <ProveedorSesion>
        <ProveedorCarrito>
          <ProveedorBolsa>
            <App />
          </ProveedorBolsa>
        </ProveedorCarrito>
      </ProveedorSesion>
    </BrowserRouter>
  </StrictMode>
);

// En la PC, la ruedita del mouse sobre un campo numérico cambia el número sin querer: se evita.
document.addEventListener(
  'wheel',
  () => {
    const activo = document.activeElement;
    if (activo && activo.type === 'number') activo.blur();
  },
  { passive: true }
);

// App instalable (solo en el build de producción, para no pelear con la recarga de Vite).
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}
