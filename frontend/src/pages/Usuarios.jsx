import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { fechaHora } from '../lib/formato';
import { useSesion } from '../lib/sesion';
import { Barra } from '../components/Layout';
import { Aviso, Chip, EstadoVacio, Hoja, useTostada } from '../components/Comunes';
import { IconoCandado, IconoClientes, IconoMas } from '../components/Iconos';

/**
 * Usuarios y permisos: quién puede entrar al sistema y qué puede hacer.
 * Cada persona tiene un rol; el rol define los permisos y el tope de descuento.
 */
const GRUPOS_PERMISOS = [
  ['Productos', ['ver_productos', 'editar_productos', 'cambiar_precios', 'ver_costos', 'ajustar_stock']],
  ['Ventas y plata', ['vender', 'anular_ventas', 'manejar_caja', 'cuentas_corrientes', 'registrar_compras', 'ver_estadisticas']],
  ['Administración', ['configurar_comercio', 'configurar_catalogo', 'gestionar_usuarios']],
];

// Combinaciones habituales para no tildar todo a mano.
const PLANTILLAS = [
  ['Vendedor', ['ver_productos', 'vender'], 10],
  ['Encargado', ['ver_productos', 'editar_productos', 'cambiar_precios', 'ajustar_stock', 'vender', 'anular_ventas', 'manejar_caja', 'cuentas_corrientes', 'registrar_compras', 'ver_estadisticas'], 20],
];

const iniciales = (nombre) =>
  nombre
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase();

export default function Usuarios() {
  const { sesion } = useSesion();
  const [pestania, setPestania] = useState('personas');
  const [personas, setPersonas] = useState(null);
  const [datosRoles, setDatosRoles] = useState(null);
  const [error, setError] = useState(null);
  const [persona, setPersona] = useState(null); // null | 'nueva' | objeto
  const [rol, setRol] = useState(null); // null | 'nuevo' | objeto
  const [tostada, avisar] = useTostada();

  const cargar = () =>
    Promise.all([api('/usuarios'), api('/roles')])
      .then(([u, r]) => {
        setPersonas(u);
        setDatosRoles(r);
      })
      .catch((e) => setError(e.message));
  useEffect(() => {
    cargar();
  }, []);

  const roles = datosRoles?.roles || [];
  const nombrePermiso = (clave) => datosRoles?.permisos.find((p) => p.clave === clave)?.nombre || clave;
  const activas = personas?.filter((p) => p.activo) || [];
  const inactivas = personas?.filter((p) => !p.activo) || [];

  return (
    <>
      <Barra
        titulo="Usuarios y permisos"
        atras={`/panel/configuracion`}
        acciones={
          <button type="button" className="btn btn--primario btn--chico" onClick={() => (pestania === 'personas' ? setPersona('nueva') : setRol('nuevo'))}>
            <IconoMas /> {pestania === 'personas' ? 'Persona' : 'Rol'}
          </button>
        }
      />
      <main className="contenido" style={{ paddingTop: 16 }}>
        <div className="secciones" role="tablist">
          {[
            ['personas', `Personas${personas ? ` · ${activas.length}` : ''}`],
            ['roles', `Roles${datosRoles ? ` · ${roles.length}` : ''}`],
          ].map(([k, t]) => (
            <button key={k} type="button" role="tab" aria-selected={pestania === k} className="secciones__item" onClick={() => setPestania(k)}>
              {t}
            </button>
          ))}
        </div>
        <Aviso>{error}</Aviso>
        {!personas && !error && <div className="cargando">Cargando…</div>}

        {personas && pestania === 'personas' && (
          <>
            <p className="muy-tenue" style={{ margin: '14px 4px 0' }}>
              Cada persona entra con su usuario y su contraseña. Si la das de baja, se le corta la sesión al instante.
            </p>
            <div className="menu-grupo" style={{ marginTop: 12 }}>
              {activas.map((p) => (
                <FilaPersona key={p.id} p={p} yo={p.id === sesion.usuario.id} onClick={() => setPersona(p)} />
              ))}
            </div>
            {inactivas.length > 0 && (
              <>
                <h2 className="rotulo-seccion">Dadas de baja</h2>
                <div className="menu-grupo">
                  {inactivas.map((p) => (
                    <FilaPersona key={p.id} p={p} onClick={() => setPersona(p)} />
                  ))}
                </div>
              </>
            )}
          </>
        )}

        {datosRoles && pestania === 'roles' && (
          <>
            <p className="muy-tenue" style={{ margin: '14px 4px 0' }}>
              El rol decide qué ve y qué puede hacer cada persona. El Administrador tiene todo y no se cambia.
            </p>
            <div className="roles" style={{ marginTop: 12 }}>
              {roles.map((r) => (
                <button key={r.id} type="button" className="rol-tarjeta" onClick={() => setRol(r)}>
                  <span className="rol-tarjeta__cabeza">
                    <strong>{r.nombre}</strong>
                    {r.esAdmin ? (
                      <span className="badge badge--ok">
                        <IconoCandado /> Tiene todo
                      </span>
                    ) : (
                      <span className="badge">{r.topeDescuento === null ? 'Sin tope de descuento' : `Descuento hasta ${r.topeDescuento} %`}</span>
                    )}
                  </span>
                  <span className="muy-tenue">
                    {r.usuarios} {r.usuarios === 1 ? 'persona' : 'personas'}
                    {!r.esAdmin && ` · ${r.permisos.length} ${r.permisos.length === 1 ? 'permiso' : 'permisos'}`}
                  </span>
                  {!r.esAdmin && (
                    <span className="rol-tarjeta__permisos">
                      {r.permisos.slice(0, 4).map((c) => (
                        <span key={c} className="pildora">
                          {nombrePermiso(c).split(' ').slice(0, 3).join(' ')}
                        </span>
                      ))}
                      {r.permisos.length > 4 && <span className="pildora">+{r.permisos.length - 4}</span>}
                      {r.permisos.length === 0 && <span className="muy-tenue">Sin permisos todavía</span>}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </>
        )}
      </main>

      {persona && (
        <HojaPersona
          persona={persona === 'nueva' ? null : persona}
          roles={roles}
          yo={persona !== 'nueva' && persona.id === sesion.usuario.id}
          onCerrar={() => setPersona(null)}
          onListo={(msg) => {
            setPersona(null);
            cargar();
            avisar(msg);
          }}
        />
      )}
      {rol && (
        <HojaRol
          rol={rol === 'nuevo' ? null : rol}
          grupos={GRUPOS_PERMISOS}
          permisos={datosRoles?.permisos || []}
          onCerrar={() => setRol(null)}
          onListo={(msg) => {
            setRol(null);
            cargar();
            avisar(msg);
          }}
        />
      )}
      {tostada}
    </>
  );
}

function FilaPersona({ p, yo, onClick }) {
  return (
    <button type="button" className={`menu-item persona${p.activo ? '' : ' persona--baja'}`} onClick={onClick}>
      <span className="perfil__avatar persona__avatar" aria-hidden="true">
        {iniciales(p.nombre) || <IconoClientes />}
      </span>
      <span className="menu-item__texto">
        <span className="una-linea">
          {p.nombre}
          {yo && <span className="muy-tenue"> · vos</span>}
        </span>
        <span className="muy-tenue una-linea">Usuario: {p.usuario}</span>
        <span className="muy-tenue una-linea">{p.ultimoLogin ? `Ingresó ${fechaHora(p.ultimoLogin)}` : 'Todavía no ingresó'}</span>
      </span>
      <span className={`badge ${p.rol?.esAdmin ? 'badge--ok' : ''}`}>{p.rol?.nombre}</span>
      <span className="menu-item__flecha" aria-hidden="true">›</span>
    </button>
  );
}

/** Alta y edición de una persona: datos, rol, contraseña y baja. */
function HojaPersona({ persona, roles, yo, onCerrar, onListo }) {
  const nueva = !persona;
  const [nombre, setNombre] = useState(persona?.nombre || '');
  const [usuario, setUsuario] = useState(persona?.usuario || '');
  const [rolId, setRolId] = useState(persona?.rol?.id ?? roles.find((r) => !r.esAdmin)?.id ?? roles[0]?.id);
  const [password, setPassword] = useState('');
  const [verClave, setVerClave] = useState(false);
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const [nuevaClave, setNuevaClave] = useState('');
  const rolElegido = roles.find((r) => r.id === rolId);

  const ejecutar = async (accion, mensaje) => {
    setGuardando(true);
    setError(null);
    try {
      await accion();
      onListo(mensaje);
    } catch (e) {
      setError(e.message);
      setGuardando(false);
    }
  };

  const guardar = () =>
    ejecutar(
      () =>
        nueva
          ? api('/usuarios', { metodo: 'POST', datos: { nombre, usuario, rolId, password } })
          : api(`/usuarios/${persona.id}`, { metodo: 'PUT', datos: { nombre, usuario, rolId } }),
      nueva ? `${nombre} ya puede ingresar` : 'Cambios guardados'
    );
  const darDeBaja = () => ejecutar(() => api(`/usuarios/${persona.id}`, { metodo: 'PUT', datos: { activo: !persona.activo } }), persona.activo ? `${persona.nombre} ya no puede ingresar` : `${persona.nombre} volvió a tener acceso`);
  const cambiarClave = () => ejecutar(() => api(`/usuarios/${persona.id}/clave`, { metodo: 'POST', datos: { password: nuevaClave } }), 'Contraseña cambiada');

  const completo = nombre.trim() && usuario.trim().length >= 3 && rolId && (!nueva || password.length >= 6);

  return (
    <Hoja titulo={nueva ? 'Nueva persona' : persona.nombre} onCerrar={onCerrar} bloqueada={guardando}>
      <label className="campo">
        <span>Nombre</span>
        <input className="input" value={nombre} maxLength={80} onChange={(e) => setNombre(e.target.value)} autoComplete="off" />
      </label>
      <label className="campo">
        <span>Usuario (con este ingresa, sin espacios)</span>
        <input className="input" type="text" value={usuario} maxLength={30} onChange={(e) => setUsuario(e.target.value.replace(/\s/g, ''))} autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="Ej.: lucia" />
      </label>
      {nueva && (
        <label className="campo">
          <span>Contraseña (mínimo 6 caracteres)</span>
          <div className="campo-clave">
            <input className="input" type={verClave ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
            <button type="button" className="campo-clave__ver" onClick={() => setVerClave(!verClave)}>
              {verClave ? 'Ocultar' : 'Ver'}
            </button>
          </div>
        </label>
      )}
      <div className="etiqueta-campo">Rol</div>
      <div className="chips">
        {roles.map((r) => (
          <Chip key={r.id} activo={rolId === r.id} onClick={() => setRolId(r.id)} disabled={yo && persona.rol?.esAdmin && !r.esAdmin}>
            {r.nombre}
          </Chip>
        ))}
      </div>
      {rolElegido && (
        <p className="muy-tenue" style={{ marginBottom: 0 }}>
          {rolElegido.esAdmin ? 'Puede hacer todo, incluso manejar usuarios.' : `Puede: ${rolElegido.permisos.length} ${rolElegido.permisos.length === 1 ? 'cosa' : 'cosas'}${rolElegido.topeDescuento === null ? '' : ` · descuento hasta ${rolElegido.topeDescuento} %`}. Editalo en la pestaña Roles.`}
        </p>
      )}

      <Aviso>{error}</Aviso>
      <button type="button" className="btn btn--primario btn--ancho btn--grande" style={{ marginTop: 16 }} disabled={guardando || !completo} onClick={guardar}>
        {guardando ? 'Guardando…' : nueva ? 'Crear persona' : 'Guardar cambios'}
      </button>

      {!nueva && (
        <>
          <div className="tarjeta" style={{ marginTop: 20 }}>
            <h3 style={{ fontSize: '1rem', marginBottom: 4 }}>Cambiar contraseña</h3>
            <p className="muy-tenue" style={{ marginTop: 0 }}>La anterior deja de servir. Avisale la nueva.</p>
            <input className="input" type="text" autoComplete="off" placeholder="Nueva contraseña (mínimo 6)" value={nuevaClave} onChange={(e) => setNuevaClave(e.target.value)} />
            <button type="button" className="btn btn--ancho" style={{ marginTop: 8 }} disabled={guardando || nuevaClave.length < 6} onClick={cambiarClave}>
              Cambiar contraseña
            </button>
          </div>
          {!yo && (
            <button type="button" className={`btn btn--ancho${persona.activo ? ' btn--peligro' : ''}`} style={{ marginTop: 14 }} disabled={guardando} onClick={darDeBaja}>
              {persona.activo ? 'Dar de baja' : 'Volver a darle acceso'}
            </button>
          )}
          {yo && <p className="muy-tenue" style={{ textAlign: 'center' }}>No podés darte de baja a vos mismo.</p>}
        </>
      )}
    </Hoja>
  );
}

/** Alta y edición de un rol: nombre, tope de descuento y permisos. */
function HojaRol({ rol, grupos, permisos, onCerrar, onListo }) {
  const nuevo = !rol;
  const solaLectura = rol?.esAdmin;
  const [nombre, setNombre] = useState(rol?.nombre || '');
  const [tope, setTope] = useState(rol?.topeDescuento ?? '');
  const [elegidos, setElegidos] = useState(new Set(rol?.permisos || []));
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const nombreDe = (clave) => permisos.find((p) => p.clave === clave)?.nombre || clave;

  const alternar = (clave) => {
    const s = new Set(elegidos);
    if (s.has(clave)) s.delete(clave);
    else s.add(clave);
    setElegidos(s);
  };

  const ejecutar = async (accion, mensaje) => {
    setGuardando(true);
    setError(null);
    try {
      await accion();
      onListo(mensaje);
    } catch (e) {
      setError(e.message);
      setGuardando(false);
    }
  };
  const guardar = () =>
    ejecutar(
      () => api(nuevo ? '/roles' : `/roles/${rol.id}`, { metodo: nuevo ? 'POST' : 'PUT', datos: { nombre, permisos: [...elegidos], topeDescuento: tope === '' ? null : Number(tope) } }),
      nuevo ? 'Rol creado' : 'Rol guardado'
    );
  const borrar = () => ejecutar(() => api(`/roles/${rol.id}`, { metodo: 'DELETE' }), 'Rol borrado');

  return (
    <Hoja titulo={nuevo ? 'Nuevo rol' : rol.nombre} onCerrar={onCerrar} bloqueada={guardando}>
      {solaLectura && <Aviso tipo="info">El Administrador puede hacer todo. No se puede cambiar ni borrar.</Aviso>}
      <label className="campo">
        <span>Nombre del rol</span>
        <input className="input" value={nombre} maxLength={60} disabled={solaLectura} onChange={(e) => setNombre(e.target.value)} placeholder="Ej.: Vendedora" />
      </label>

      {nuevo && (
        <>
          <div className="etiqueta-campo">Empezar desde</div>
          <div className="chips" style={{ marginBottom: 16 }}>
            {PLANTILLAS.map(([n, p, t]) => (
              <Chip
                key={n}
                onClick={() => {
                  setElegidos(new Set(p));
                  setTope(t);
                  if (!nombre) setNombre(n);
                }}
              >
                {n}
              </Chip>
            ))}
          </div>
        </>
      )}

      {!solaLectura && (
        <>
          <div className="etiqueta-campo">Descuento máximo al vender</div>
          <div className="tope">
            <input className="input num" type="number" inputMode="decimal" min="0" max="100" placeholder="Sin tope" value={tope} onChange={(e) => setTope(e.target.value)} />
            <span className="tenue">%</span>
          </div>
          <p className="muy-tenue" style={{ margin: '6px 2px 18px' }}>Dejalo vacío si puede dar cualquier descuento.</p>
        </>
      )}

      {grupos.map(([titulo, claves]) => (
        <section key={titulo} className="grupo-filtro">
          <h3>{titulo}</h3>
          <div className="menu-grupo">
            {claves.map((c) => (
              <label key={c} className="interruptor interruptor--fila">
                <span>{nombreDe(c)}</span>
                <input type="checkbox" checked={solaLectura || elegidos.has(c)} disabled={solaLectura} onChange={() => alternar(c)} />
              </label>
            ))}
          </div>
        </section>
      ))}

      <Aviso>{error}</Aviso>
      {!solaLectura && (
        <>
          <button type="button" className="btn btn--primario btn--ancho btn--grande" disabled={guardando || !nombre.trim()} onClick={guardar}>
            {guardando ? 'Guardando…' : nuevo ? 'Crear rol' : 'Guardar rol'}
          </button>
          {!nuevo && (
            <>
              <button type="button" className="btn btn--ancho btn--peligro" style={{ marginTop: 10 }} disabled={guardando || rol.usuarios > 0} onClick={borrar}>
                Borrar rol
              </button>
              {rol.usuarios > 0 && <p className="muy-tenue" style={{ textAlign: 'center' }}>Para borrarlo, pasá primero a sus {rol.usuarios} personas a otro rol.</p>}
            </>
          )}
        </>
      )}
    </Hoja>
  );
}
