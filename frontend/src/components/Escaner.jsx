import { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { Hoja } from './Comunes';

/**
 * Lee un QR con la cámara del celular. Devuelve el texto leído (la URL de
 * la etiqueta o el código). La cámara del navegador solo funciona en
 * HTTPS (o localhost); si no se puede, se avisa y se escribe el código.
 */
export default function Escaner({ onLeer, onCerrar }) {
  const video = useRef(null);
  const [error, setError] = useState(null);
  // En una ref: así la cámara no se reinicia cada vez que la pantalla se redibuja.
  const refLeer = useRef(onLeer);
  refLeer.current = onLeer;

  useEffect(() => {
    let flujo = null;
    let activo = true;
    let cuadro = null;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });

    async function iniciar() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError('La cámara solo funciona con conexión segura (https). Escribí el código o usá la cámara del celular para abrir el QR.');
        return;
      }
      try {
        flujo = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
        if (!activo) return;
        video.current.srcObject = flujo;
        await video.current.play();
        mirar();
      } catch {
        setError('No se pudo usar la cámara. Revisá el permiso o escribí el código.');
      }
    }

    function mirar() {
      if (!activo) return;
      const v = video.current;
      if (v && v.readyState >= 2) {
        const lado = Math.min(v.videoWidth, v.videoHeight, 640);
        canvas.width = lado;
        canvas.height = lado;
        ctx.drawImage(v, (v.videoWidth - lado) / 2, (v.videoHeight - lado) / 2, lado, lado, 0, 0, lado, lado);
        const datos = ctx.getImageData(0, 0, lado, lado);
        const qr = jsQR(datos.data, lado, lado, { inversionAttempts: 'dontInvert' });
        if (qr && qr.data) {
          activo = false;
          navigator.vibrate?.(60);
          refLeer.current(qr.data);
          return;
        }
      }
      cuadro = requestAnimationFrame(mirar);
    }

    iniciar();
    return () => {
      activo = false;
      cancelAnimationFrame(cuadro);
      flujo?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return (
    <Hoja titulo="Escanear etiqueta" onCerrar={onCerrar}>
      {error ? (
        <div className="aviso aviso--info">{error}</div>
      ) : (
        <div className="escaner">
          <video ref={video} playsInline muted />
          <div className="escaner__marco" />
        </div>
      )}
    </Hoja>
  );
}

/** De lo leído en un QR saca el código: acepta la URL de la etiqueta (/p/0147-MN) o el código solo. */
export function codigoDesdeQr(texto) {
  const m = /\/p\/([^/?#]+)/.exec(texto);
  return decodeURIComponent(m ? m[1] : texto).trim();
}
