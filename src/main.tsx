import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'

// Tras un despliegue nuevo, una pestaña abierta desde antes pide archivos de
// exportación (Word/PDF/Excel) que ya no existen en el servidor. Vite avisa con
// "vite:preloadError": recargamos para tomar la versión nueva. Los borradores
// de informes y cotizaciones se guardan en el navegador, así que no se pierden.
// El tope de 1 recarga por minuto evita un ciclo si el archivo falta de verdad.
const RELOAD_KEY = 'infoelec-chunk-reload-at'
window.addEventListener('vite:preloadError', event => {
  try {
    const last = Number(sessionStorage.getItem(RELOAD_KEY) || 0)
    if (Date.now() - last < 60_000) return // ya se intentó: deja que la app muestre el error
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()))
  } catch {
    // sin sessionStorage: igual se intenta recargar una vez
  }
  event.preventDefault()
  window.location.reload()
})

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
