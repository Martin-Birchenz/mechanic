import { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { apiFetch } from "../../api/client";
import { consultarEstadoBasico } from "../../api/portalPublico";
import VerificarDetalle from "../../components/public/VerificarDetalle";
import logoOzono from "../../assets/clientes/ozono-logo.jpg";
import { aplicarIdentidadPestana } from "../../lib/identidad-pestana";
import "./ozono.css";

// Página a medida de OZONO A/C Automotor (Nogoyá). Los datos del negocio van fijos acá;
// las "Novedades" las carga el taller desde Mi Taller y llegan por la API pública.
const TEL_WA = "5493435409192";
const WA_TURNO = `https://wa.me/${TEL_WA}?text=${encodeURIComponent("Hola, quiero sacar un turno en OZONO")}`;
const MAPS = "https://www.google.com/maps/search/?api=1&query=Federaci%C3%B3n+644+Nogoy%C3%A1+Entre+R%C3%ADos";
const ETAPAS = [
  { key: "INGRESADO", label: "Recibido" },
  { key: "EN_DIAGNOSTICO", label: "Diagnóstico" },
  { key: "ESPERANDO_REPUESTO", label: "Repuestos" },
  { key: "EN_REPARACION", label: "En taller" },
  { key: "LISTO", label: "Listo" },
];
const DIAS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];

// 16° = frío total, 30° = calor total.
function mezcla(v) {
  const p = (v - 16) / 14;
  const frio = [43, 123, 255];
  const hielo = [232, 241, 255];
  const calor = [255, 107, 31];
  const [a, b, t] = p < 0.5 ? [frio, hielo, p * 2] : [hielo, calor, (p - 0.5) * 2];
  return `rgb(${a.map((x, k) => Math.round(x + (b[k] - x) * t)).join(",")})`;
}

function textosDial(v) {
  if (v <= 21) return { estado: "Aire acondicionado", frase: "Que no te falte el", resalte: "fresco", bajada: "Reparamos e instalamos el aire acondicionado de tu auto, camioneta o camión." };
  if (v >= 25) return { estado: "Calefacción", frase: "Que no te agarre el", resalte: "frío", bajada: "Reparamos e instalamos la calefacción de tu vehículo antes de que llegue el invierno." };
  return { estado: "Clima y electricidad", frase: "Tu vehículo, a la", resalte: "temperatura justa", bajada: "Aire, calefacción y electricidad del automotor. Todo en un solo taller de Nogoyá." };
}

// Día y hora de Argentina, sin depender de la zona horaria del visitante.
function ahoraArgentina() {
  const partes = {};
  new Intl.DateTimeFormat("en-US", { timeZone: "America/Argentina/Cordoba", weekday: "short", hour: "numeric", minute: "numeric", hour12: false })
    .formatToParts(new Date())
    .forEach((x) => { partes[x.type] = x.value; });
  const dia = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }[partes.weekday];
  return { dia, min: (Number(partes.hour) % 24) * 60 + Number(partes.minute) };
}

const MARCAS = Array.from({ length: 15 }, (_, i) => {
  const ang = ((-135 + i * (270 / 14)) * Math.PI) / 180;
  const mayor = i % 2 === 0;
  const r1 = mayor ? 132 : 140;
  const r2 = 150;
  return { i, mayor, x1: 200 + r1 * Math.sin(ang), y1: 200 - r1 * Math.cos(ang), x2: 200 + r2 * Math.sin(ang), y2: 200 - r2 * Math.cos(ang) };
});

export default function TallerOzono() {
  const { slug } = useParams();
  const [temp, setTemp] = useState(18);
  const [novedades, setNovedades] = useState([]);
  const [patente, setPatente] = useState("");
  const [buscando, setBuscando] = useState(false);
  const [resultado, setResultado] = useState(null);
  const [errorPatente, setErrorPatente] = useState(null);

  const consultar = async (e) => {
    e.preventDefault();
    const limpia = patente.trim().toUpperCase().replace(/\s+/g, "");
    if (!limpia) return;
    setBuscando(true);
    setErrorPatente(null);
    setResultado(null);
    try {
      setResultado(await consultarEstadoBasico(slug, limpia));
    } catch (err) {
      setErrorPatente(err.message || `No encontramos una orden activa o reciente para la patente ${limpia}.`);
    } finally {
      setBuscando(false);
    }
  };
  const etapaActual = resultado ? ETAPAS.findIndex((x) => x.key === resultado.orden?.estado) : -1;

  useEffect(() => aplicarIdentidadPestana({ titulo: "OZONO A/C Automotor · Nogoyá", icono: logoOzono }), []);

  useEffect(() => {
    let vivo = true;
    if (slug) {
      apiFetch(`/public/${encodeURIComponent(slug)}`)
        .then((r) => vivo && setNovedades(Array.isArray(r?.data?.novedades) ? r.data.novedades : []))
        .catch(() => {});
    }
    return () => { vivo = false; };
  }, [slug]);

  const t = textosDial(temp);
  const color = temp <= 22 ? mezcla(Math.min(temp, 19)) : temp >= 24 ? mezcla(temp) : "#cfe0ff";
  const { dia, min } = useMemo(() => ahoraArgentina(), []);
  const laborable = dia >= 1 && dia <= 5;
  const abierto = laborable && min >= 510 && min < 1110;
  const textoAbierto = abierto ? "Abierto ahora" : laborable && min < 510 ? "Abrimos hoy a las 8:30" : "Cerrado ahora";

  return (
    <div className="oz" style={{ "--mix": color }}>
      <header className="oz-top">
        <div className="wrap">
          <a className="brand" href="#inicio" aria-label="OZONO A/C Automotor, inicio">
            <img src={logoOzono} alt="" width="44" height="44" />
            <span><b>OZONO</b><small>A/C AUTOMOTOR</small></span>
          </a>
          <a className="btn" href={WA_TURNO} target="_blank" rel="noopener noreferrer">Sacá tu turno</a>
        </div>
      </header>

      <main>
        <section className="hero" id="inicio" style={{ padding: 0 }}>
          <div className="wrap">
            <div>
              <div className="estado"><i /><span>{t.estado}</span></div>
              <h1 aria-live="polite">{t.frase} <em>{t.resalte}</em></h1>
              <p className="lead">{t.bajada}</p>
              <div className="acciones">
                <a className="btn" href={WA_TURNO} target="_blank" rel="noopener noreferrer">Escribinos por WhatsApp</a>
                <a className="btn ghost" href="#servicios">Ver servicios</a>
                <a className="btn ghost" href="#consulta">Consultar mi vehículo</a>
              </div>
            </div>

            <div className="dial-box">
              <div className="dial" aria-hidden="true">
                <svg viewBox="0 0 400 400">
                  <defs>
                    <linearGradient id="oz-arco" x1="0" x2="1">
                      <stop offset="0" stopColor="#2b7bff" /><stop offset=".5" stopColor="#e8f1ff" /><stop offset="1" stopColor="#ff6b1f" />
                    </linearGradient>
                  </defs>
                  <circle cx="200" cy="200" r="186" fill="#0b1830" stroke="#1d2c47" strokeWidth="2" />
                  <path d="M 62.2 306.5 A 172 172 0 1 1 337.8 306.5" fill="none" stroke="url(#oz-arco)" strokeWidth="10" strokeLinecap="round" opacity=".9" />
                  <g stroke="#7d95bd" strokeLinecap="round">
                    {MARCAS.map((m) => <line key={m.i} x1={m.x1.toFixed(1)} y1={m.y1.toFixed(1)} x2={m.x2.toFixed(1)} y2={m.y2.toFixed(1)} strokeWidth={m.mayor ? 3 : 2} />)}
                  </g>
                  <g className="aguja" style={{ transform: `rotate(${-135 + ((temp - 16) / 14) * 270}deg)` }}>
                    <path d="M200 38 L190 70 L210 70 Z" fill="#fff" />
                  </g>
                </svg>
                <div className="lectura"><b>{temp}°</b><span>temperatura</span></div>
              </div>
              <label htmlFor="oz-temp">Movelo: frío o calefacción</label>
              <input type="range" id="oz-temp" min="16" max="30" step="1" value={temp} onChange={(e) => setTemp(Number(e.target.value))} />
              <div className="extremos"><span>Frío</span><span>Calor</span></div>
            </div>
          </div>
        </section>

        <div className="franja">
          <div className="wrap">
            <div className="dato"><small>Estamos en</small><strong>Federación 644, Nogoyá</strong></div>
            <div className="dato"><small>Atendemos</small><strong>Lunes a viernes · 8:30 a 18:30</strong></div>
            <div className="dato"><small>Ahora</small><strong className="abierto"><i className={`punto${abierto ? " on" : ""}`} /><span>{textoAbierto}</span></strong></div>
          </div>
        </div>

        <section className="consulta" id="consulta" aria-labelledby="oz-consulta">
          <div className="wrap">
            <h2 id="oz-consulta">Mirá cómo va tu vehículo</h2>
            <p className="sub">Escribí la patente y te mostramos en qué etapa está el trabajo.</p>
            <form className="patente-form" onSubmit={consultar}>
              <label className="placa">
                <span className="sr-only">Patente de tu vehículo</span>
                <span className="placa-arg">ARGENTINA</span>
                <input type="text" value={patente} onChange={(e) => setPatente(e.target.value.toUpperCase())} disabled={buscando} maxLength={9} autoCapitalize="characters" autoComplete="off" spellCheck={false} placeholder="AB123CD" />
              </label>
              <button type="submit" className="btn" disabled={buscando}>{buscando ? "Buscando..." : "Ver estado"}</button>
            </form>
            {errorPatente && <p role="alert" className="error-patente">{errorPatente}</p>}
            {resultado && (
              <div className="resultado" aria-live="polite">
                <div className="resultado-cab">
                  <span className="chip-patente">{resultado.vehiculo?.patente}</span>
                  <b>{[resultado.vehiculo?.marca, resultado.vehiculo?.modelo].filter(Boolean).join(" ")}</b>
                  {etapaActual >= 0 && <span className="estado-chip">{ETAPAS[etapaActual].label}</span>}
                </div>
                {etapaActual >= 0 && resultado.orden?.estado !== "ENTREGADO" && (
                  <ol className="etapas" aria-label="Etapas del trabajo">
                    {ETAPAS.map((e, i) => (
                      <li key={e.key} className={i <= etapaActual ? "hecha" : ""}><i /><span>{e.label}</span></li>
                    ))}
                  </ol>
                )}
                {!resultado.completo && <VerificarDetalle tema="azul" whatsapp={TEL_WA} patente={resultado.vehiculo?.patente} tallerNombre="OZONO" />}
              </div>
            )}
          </div>
        </section>

        <section id="servicios">
          <div className="wrap">
            <h2>Clima y electricidad, en un solo taller</h2>
            <p className="sub">Todo lo que le pasa al aire y a la parte eléctrica de tu vehículo se resuelve acá.</p>
            <div className="grupos">
              <div className="grupo clima">
                <h3>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M12 2v20M4.500 6.500l15 11M19.500 6.500l-15 11M9 3.500l3 2.500 3-2.500M9 20.500l3-2.500 3 2.500" /></svg>
                  Clima
                </h3>
                <p>Para viajar y trabajar a la temperatura justa, todo el año.</p>
                <ul>
                  <li><b>Aire acondicionado</b><span>Instalación y reparación.</span></li>
                  <li><b>Calefacción</b><span>Instalación y reparación.</span></li>
                </ul>
              </div>
              <div className="grupo elec">
                <h3>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true"><path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z" /></svg>
                  Electricidad
                </h3>
                <p>Para que arranque, cargue e ilumine como tiene que ser.</p>
                <ul>
                  <li><b>Arranques y alternadores</b><span>Reparación.</span></li>
                  <li><b>Instalaciones eléctricas</b><span>Para tu vehículo.</span></li>
                  <li><b>Luces</b><span>Control y mantenimiento.</span></li>
                  <li><b>Tableros</b><span>Desarme.</span></li>
                  <li><b>Electricidad en general</b><span>Si no está en la lista, consultanos.</span></li>
                </ul>
              </div>
            </div>
            <div className="vehiculos"><b>Trabajamos con</b><span className="chip">Autos</span><span className="chip">Camionetas</span><span className="chip">Camiones</span></div>
          </div>
        </section>

        {novedades.length > 0 && (
          <section aria-label="Novedades" style={{ paddingTop: 0 }}>
            <div className="wrap">
              <h2>Novedades</h2>
              <ul className="novedades">
                {novedades.map((n) => (
                  <li key={n.id}>
                    <img src={n.imagen_url} alt={n.titulo || "Novedad de OZONO"} loading="lazy" />
                    {n.titulo && <p>{n.titulo}</p>}
                  </li>
                ))}
              </ul>
            </div>
          </section>
        )}

        <section className="turno" id="turno">
          <div className="wrap">
            <div>
              <h2>Sacá turno y no esperes de más</h2>
              <p>Atendemos con turno previo. Escribinos por WhatsApp contando qué le pasa a tu vehículo y te respondemos para coordinar el día.</p>
              <a className="btn" href={WA_TURNO} target="_blank" rel="noopener noreferrer">Pedir turno por WhatsApp</a>
            </div>
            <div className="nota">
              <div className="num">5,0</div>
              <span className="estrellas" aria-label="5 estrellas de 5">★★★★★</span>
              <p><b>Calificación en Google</b> · basada en 3 reseñas de clientes.</p>
            </div>
          </div>
        </section>

        <section className="contacto" id="contacto">
          <div className="wrap">
            <div className="card">
              <h3>Dónde encontrarnos</h3>
              <dl>
                <dt>Dirección</dt><dd>Federación 644<br />E3150 Nogoyá, Entre Ríos</dd>
                <dt>Teléfono</dt><dd><a href="tel:+543435409192">03435 40-9192</a></dd>
                <dt>WhatsApp</dt><dd><a href={`https://wa.me/${TEL_WA}`} target="_blank" rel="noopener noreferrer">+54 3435 40-9192</a></dd>
                <dt>Instagram</dt><dd><a href="https://www.instagram.com/ozonorefrigeracion/" target="_blank" rel="noopener noreferrer">@ozonorefrigeracion</a></dd>
              </dl>
              <div className="acciones"><a className="btn ghost" href={MAPS} target="_blank" rel="noopener noreferrer">Cómo llegar</a></div>
            </div>
            <div className="card">
              <h3>Horarios</h3>
              <table className="horarios">
                <tbody>
                  {[1, 2, 3, 4, 5, 6, 0].map((d) => (
                    <tr key={d} className={`${d === 0 || d === 6 ? "cerrado" : ""}${d === dia ? " hoy" : ""}`}>
                      <td>{DIAS[d]}</td><td>{d === 0 || d === 6 ? "Cerrado" : "8:30 a 18:30"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </main>

      <footer>
        <div className="wrap"><span>OZONO A/C Automotor · Nogoyá, Entre Ríos</span><span>Aire acondicionado y electricidad del automotor</span></div>
      </footer>
    </div>
  );
}
