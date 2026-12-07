// ════════════════════════════════════════════════════════════
//  🦋 CAFÉ MADDRE — POS.JS
//  Lógica exclusiva de la caja (pos.html)
//  Requiere shared.js cargado antes.
//
//  Dinámica (desde oct 2026): sin mesa, sin variedad, sin cliente.
//  Cuadrícula de productos → cada toque suma 1 → Facturar = una venta.
//  Cada venta queda como "TICKET NN" del día (se guarda en la columna sector).
// ════════════════════════════════════════════════════════════

// ── Entrada a la caja ──────────────────────────────────────────
window.addEventListener("load", () => setTimeout(() => {
  const savedPin    = localStorage.getItem("maddre_pos_pin");
  const savedNombre = localStorage.getItem("maddre_pos_nombre");
  const bypass      = sessionStorage.getItem("maddre_pos_bypass");
  if (bypass) {
    sessionStorage.removeItem("maddre_pos_bypass");
    state.adminPass   = bypass;
    state.adminNombre = "Admin";
    showScreen("pos");
    initPOS();
  } else if (savedPin) {
    state.posPin      = savedPin;
    state.adminNombre = savedNombre || "";
    showScreen("pos");
    initPOS();
  } else {
    showScreen("pin");
  }
}, 800));

let posState = {
  productos: [],     // [{nombre, precio}] desde la pestaña CONFIG
  ticket: {},        // { NOMBRE: cantidad } — orden de inserción = orden del ticket
  numTicket: 1,      // número del próximo ticket del día
  editandoId: null,  // id de la venta en edición (null = ticket nuevo)
  enviando: false,
};

async function initPOS() {
  showLoading();
  let res = await api("getProducts");
  // Si Google no responde, seguir intentando solo (sin quedarse en "Cargando...").
  while (!res.ok) {
    hideLoading();
    toast("⏳ Google no responde, reintentando…", 8000);
    await new Promise(r => setTimeout(r, 5000));
    showLoading();
    res = await api("getProducts");
  }
  hideLoading();
  posState.productos = (res.productos || [])
    .map((p, i) => ({ nombre: p.nombre, precio: Number(p.precio) || 0, vendidos: Number(p.vendidos) || 0, orden: i }))
    // Más vendidos (últimos 30 días) primero; empates conservan el orden de CONFIG.
    // Se ordena solo al abrir la caja para que los botones no se muevan mientras se cobra.
    .sort((a, b) => b.vendidos - a.vendidos || a.orden - b.orden);
  tkRestaurarTicket();
  renderGrid();
  renderTicket();
  loadPedidosHoy();
}

// ── Emoji por producto ────────────────────────────────────────
// Se busca por palabra clave en el nombre; el primero que coincide gana,
// así que las claves más específicas van antes ("CAFE X" antes que "CAFE").
const TK_EMOJIS = [
  ["ROLLITO", "🌀"], ["CROISSANT", "🥐"], ["WAFFLE", "🧇"], ["BAGUETTE", "🥖"],
  ["PAN", "🍞"], ["CAMPESINO", "🌾"], ["SANDIWCH", "🥪"], ["SANDWICH", "🥪"],
  ["TINTO", "☕"], ["LATTE", "🥛"], ["AROMATICA", "🍵"], ["CAPUCHINO", "☕"],
  ["MOCA", "🍫"], ["MOKA", "🍫"], ["MILO", "🥤"], ["SODA", "🫧"], ["BAILEYS", "🥃"],
  ["MALTEADA", "🍨"], ["PASTEL", "🥮"], ["TORTA", "🍌"], ["EMPANADA", "🥟"], ["DEDITO", "🧀"],
  ["TALLER", "🎨"], ["CAFE X", "🫘"], ["GRANO", "🫘"], ["GALLETA", "🍪"],
  ["JUGO", "🧃"], ["AGUA", "💧"], ["TE ", "🍵"], ["CAFE", "☕"],
];

// Productos que no tienen emoji propio: ícono dibujado a mano (SVG).
const TK_ICONOS = {
  ROLLITO: `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <radialGradient id="tkRollMasa" cx="38%" cy="32%" r="75%">
        <stop offset="0" stop-color="#F6C98A"/><stop offset=".6" stop-color="#E3A35E"/><stop offset="1" stop-color="#B9733A"/>
      </radialGradient>
    </defs>
    <ellipse cx="32" cy="58.5" rx="21" ry="3.5" fill="#000" opacity=".13"/>
    <circle cx="32" cy="31" r="26" fill="url(#tkRollMasa)" stroke="#9C5A26" stroke-width="2"/>
    <path d="M32 31 a3 3 0 0 1 6 0 a6 6 0 0 1 -12 0 a9 9 0 0 1 18 0 a12 12 0 0 1 -24 0 a15 15 0 0 1 30 0 a18 18 0 0 1 -36 0 a21 21 0 0 1 42 0"
      fill="none" stroke="#7E3F15" stroke-width="3.4" stroke-linecap="round" opacity=".9"/>
    <path d="M13 22 q3 -7 10 -5 q5 2 9 -1 q6 -3 11 0 q5 2 8 6 q1 3 -2 3 q-2 0 -2 4 q0 3 -2 3 q-2 0 -2 -3 q0 -3 -3 -2 q-4 1 -7 -1 q-3 -1 -5 2 q-1 5 -3 5 q-2 0 -2 -4 q0 -3 -3 -2 q-4 1 -5 -2 z"
      fill="#FFF8EE" stroke="#EADBC6" stroke-width=".8"/>
    <ellipse cx="22" cy="20" rx="4" ry="1.4" fill="#fff" opacity=".9"/>
    <circle cx="44" cy="44" r="1" fill="#7E3F15"/><circle cx="20" cy="42" r=".9" fill="#7E3F15"/><circle cx="34" cy="49" r=".9" fill="#7E3F15"/>
  </svg>`,
  // Pastel de hojaldre: cuadrado dorado con capas
  PASTEL: `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="tkHojLado" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#F2BE6E"/><stop offset="1" stop-color="#CF8434"/>
      </linearGradient>
      <radialGradient id="tkHojTapa" cx="40%" cy="30%" r="80%">
        <stop offset="0" stop-color="#FFE3A8"/><stop offset=".55" stop-color="#EFAE55"/><stop offset="1" stop-color="#C77A2C"/>
      </radialGradient>
    </defs>
    <ellipse cx="32" cy="56" rx="26" ry="3.2" fill="#000" opacity=".13"/>
    <path d="M7 30 h50 v18 q0 6 -6 6 h-38 q-6 0 -6 -6 z" fill="url(#tkHojLado)" stroke="#A9601E" stroke-width="1.5"/>
    <g fill="none" stroke-linecap="round">
      <path d="M8 34 q4 -1.5 8 0 t8 0 t8 0 t8 0 t8 0 t8 0" stroke="#FFE9BD" stroke-width="1.7"/>
      <path d="M8 37.5 q4 1.5 8 0 t8 0 t8 0 t8 0 t8 0 t8 0" stroke="#A9601E" stroke-width="1" opacity=".55"/>
      <path d="M8 41 q4 -1.5 8 0 t8 0 t8 0 t8 0 t8 0 t8 0" stroke="#FFE9BD" stroke-width="1.7"/>
      <path d="M8 44.5 q4 1.5 8 0 t8 0 t8 0 t8 0 t8 0 t8 0" stroke="#A9601E" stroke-width="1" opacity=".55"/>
      <path d="M9 48 q4 -1.5 8 0 t8 0 t8 0 t8 0 t8 0 t7 0" stroke="#FFE9BD" stroke-width="1.6"/>
    </g>
    <path d="M5 26 q0 -12 10 -12 h34 q10 0 10 12 q0 7 -9 7 h-36 q-9 0 -9 -7 z" fill="url(#tkHojTapa)" stroke="#B26A22" stroke-width="1.5"/>
    <ellipse cx="22" cy="19" rx="9" ry="2.4" fill="#fff" opacity=".5"/>
    <g fill="#B8702A" opacity=".55">
      <circle cx="40" cy="22" r="1"/><circle cx="47" cy="25" r=".8"/><circle cx="15" cy="27" r=".8"/><circle cx="33" cy="27" r=".7"/>
    </g>
  </svg>`,
  // Torta de banano: tajada con rodajas de banano encima
  TORTA: `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="tkTorMiga" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#F0CB8A"/><stop offset="1" stop-color="#D59A55"/>
      </linearGradient>
    </defs>
    <ellipse cx="32" cy="57" rx="24" ry="3.2" fill="#000" opacity=".13"/>
    <path d="M9 53 V28 Q9 15 32 15 Q55 15 55 28 V53 Z" fill="#8A4B1F"/>
    <path d="M13 51 V29 Q13 19 32 19 Q51 19 51 29 V51 Z" fill="url(#tkTorMiga)"/>
    <g fill="#6E3A16" opacity=".75">
      <circle cx="20" cy="30" r="1.1"/><circle cx="29" cy="36" r="1.3"/><circle cx="41" cy="31" r="1"/>
      <circle cx="23" cy="43" r="1.2"/><circle cx="36" cy="45" r="1"/><circle cx="44" cy="40" r="1.3"/><circle cx="33" cy="27" r=".9"/>
    </g>
    <g>
      <ellipse cx="22" cy="15" rx="7.5" ry="5" fill="#FBEBB0" stroke="#D9B85A" stroke-width="1.4"/>
      <ellipse cx="42" cy="15" rx="7.5" ry="5" fill="#FBEBB0" stroke="#D9B85A" stroke-width="1.4"/>
      <ellipse cx="32" cy="11.5" rx="7.5" ry="5" fill="#FDF1C4" stroke="#D9B85A" stroke-width="1.4"/>
      <g fill="#B08A3A"><circle cx="22" cy="15" r=".9"/><circle cx="42" cy="15" r=".9"/><circle cx="32" cy="11.5" r=".9"/></g>
    </g>
  </svg>`,
};

// Devuelve HTML (emoji o ícono propio) para mostrar junto al producto.
function tkIcono(nombre) {
  const n = " " + nombre.toUpperCase() + " ";
  const clave = Object.keys(TK_ICONOS).find(k => n.includes(" " + k));
  return clave ? `<span class="tk-ico">${TK_ICONOS[clave]}</span>` : tkEmoji(nombre);
}

function tkEmoji(nombre) {
  // La clave tiene que estar al inicio de una palabra: "PAN" no debe agarrar "EMPANADA".
  const n = " " + nombre.toUpperCase().normalize("NFD").replace(/[̀-ͯ]/g, "") + " ";
  const hit = TK_EMOJIS.find(([clave]) => n.includes(" " + clave));
  return hit ? hit[1] : "🦋";
}

const fmt = n => "$" + Number(n || 0).toLocaleString("es-CO");
const tkNumStr = n => "TICKET " + String(n).padStart(2, "0");

// ── Cuadrícula ────────────────────────────────────────────────
function renderGrid() {
  const el = document.getElementById("tk-grid");
  el.innerHTML = "";
  posState.productos.forEach(p => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "tk-tile";
    btn.dataset.nombre = p.nombre;
    btn.innerHTML = `
      <span class="tk-tile-emoji">${tkIcono(p.nombre)}</span>
      <span class="tk-tile-name"></span>
      <span class="tk-tile-price">${fmt(p.precio)}</span>
      <span class="tk-tile-badge hidden"></span>`;
    btn.querySelector(".tk-tile-name").textContent = p.nombre;
    btn.onclick = () => tkSumar(p.nombre, 1);
    el.appendChild(btn);
  });
}

function tkSumar(nombre, delta) {
  const actual = posState.ticket[nombre] || 0;
  const nueva = actual + delta;
  if (nueva <= 0) delete posState.ticket[nombre];
  else posState.ticket[nombre] = nueva;
  renderTicket();
}

function tkPrecio(nombre) {
  return posState.productos.find(p => p.nombre === nombre)?.precio || 0;
}

function tkTotal() {
  return Object.entries(posState.ticket).reduce((s, [n, q]) => s + tkPrecio(n) * q, 0);
}

// ── Ticket actual ─────────────────────────────────────────────
function renderTicket() {
  const entries = Object.entries(posState.ticket);
  const total = tkTotal();
  const unidades = entries.reduce((s, [, q]) => s + q, 0);

  document.getElementById("tk-num").textContent = posState.editandoId ? "EDITANDO" : tkNumStr(posState.numTicket);
  document.getElementById("tk-total").textContent = fmt(total);
  document.getElementById("tk-count").textContent = unidades ? `${unidades} ítem${unidades === 1 ? "" : "s"}` : "";

  const itemsEl = document.getElementById("tk-items");
  if (!entries.length) {
    itemsEl.innerHTML = "<p class='tk-empty'>Toca un producto para agregarlo</p>";
  } else {
    itemsEl.innerHTML = "";
    entries.forEach(([nombre, qty]) => {
      const row = document.createElement("div");
      row.className = "tk-item";
      row.innerHTML = `
        <button class="tk-item-btn" aria-label="Quitar uno">−</button>
        <span class="tk-item-qty">${qty}</span>
        <span class="tk-item-name"><span class="tk-item-ico">${tkIcono(nombre)}</span> <span></span></span>
        <span class="tk-item-sub">${fmt(tkPrecio(nombre) * qty)}</span>`;
      row.querySelector(".tk-item-name > span:last-child").textContent = nombre;
      row.querySelector(".tk-item-btn").onclick = () => tkSumar(nombre, -1);
      itemsEl.appendChild(row);
    });
  }

  // Contador sobre cada tile de la cuadrícula
  document.querySelectorAll(".tk-tile").forEach(t => {
    const q = posState.ticket[t.dataset.nombre] || 0;
    const badge = t.querySelector(".tk-tile-badge");
    badge.textContent = q;
    badge.classList.toggle("hidden", !q);
    t.classList.toggle("on", q > 0);
  });

  document.getElementById("tk-facturar-btn").disabled = !entries.length || posState.enviando;
  document.getElementById("tk-limpiar-btn").disabled = !entries.length || posState.enviando;
  document.getElementById("tk-facturar-btn").textContent = posState.editandoId ? "✓ Guardar cambios" : "Facturar";
  document.getElementById("tk-cancelar-edicion-btn").classList.toggle("hidden", !posState.editandoId);
  document.getElementById("tk-calc").classList.toggle("hidden", !entries.length);
  tkCalcVueltas();
  tkGuardarTicket();
}

// El ticket en curso se guarda en el teléfono: si Android recarga la app
// al volver de otra (WhatsApp, Nequi…), no se pierde lo que se iba marcando.
function tkGuardarTicket() {
  if (posState.editandoId) return; // una edición no se guarda: al recargar se vuelve al ticket nuevo
  try { localStorage.setItem("maddre_pos_ticket", JSON.stringify(posState.ticket)); } catch (e) {}
}

function tkRestaurarTicket() {
  let guardado = {};
  try { guardado = JSON.parse(localStorage.getItem("maddre_pos_ticket") || "{}") || {}; } catch (e) {}
  Object.entries(guardado).forEach(([nombre, q]) => {
    if (posState.productos.some(p => p.nombre === nombre) && Number(q) > 0) posState.ticket[nombre] = Number(q);
  });
}

// En celular el ticket es una barra abajo; tocar la cabecera lo expande/colapsa.
function tkTogglePanel() {
  document.getElementById("tk-panel").classList.toggle("open");
}

// Botón "Borrar pedido": descarta el pedido que se está tomando para empezar de nuevo
// (no toca nada ya facturado).
function tkBorrarPedido() {
  if (!Object.keys(posState.ticket).length) return;
  tkLimpiar();
  toast("Pedido borrado — empieza de nuevo");
}

function tkLimpiar() {
  posState.ticket = {};
  document.getElementById("tk-paga").value = "";
  renderTicket();
}

// ── Calculadora de vueltas ────────────────────────────────────
function tkPagaCon(valor) {
  const total = tkTotal();
  const input = document.getElementById("tk-paga");
  input.value = valor === "exacto" ? total.toLocaleString("es-CO") : Number(valor).toLocaleString("es-CO");
  tkCalcVueltas();
}

function tkCalcVueltas() {
  const input = document.getElementById("tk-paga");
  const out = document.getElementById("tk-vueltas");
  const digitos = input.value.replace(/\D/g, "");
  if (input.value && input.value !== Number(digitos).toLocaleString("es-CO")) {
    input.value = digitos ? Number(digitos).toLocaleString("es-CO") : "";
  }
  const paga = Number(digitos) || 0;
  const total = tkTotal();
  if (!paga || !total) { out.textContent = ""; out.className = "tk-vueltas"; return; }
  const diff = paga - total;
  if (diff >= 0) {
    out.textContent = `Vueltas: ${fmt(diff)}`;
    out.className = "tk-vueltas ok";
  } else {
    out.textContent = `Faltan: ${fmt(-diff)}`;
    out.className = "tk-vueltas falta";
  }
}

// ── Facturar ──────────────────────────────────────────────────
function tkProductosStr() {
  return Object.entries(posState.ticket).map(([n, q]) => `${n} x${q}`).join(", ");
}

async function tkFacturar() {
  if (posState.enviando || !Object.keys(posState.ticket).length) return;
  if (posState.editandoId) return tkGuardarEdicion();

  const numero = tkNumStr(posState.numTicket);
  const productos = tkProductosStr();
  const total = tkTotal();

  posState.enviando = true;
  renderTicket();
  showLoading();
  const res = await api("registerSale", { correo: "", sector: numero, productos, total, puntos_sumados: 0 })
    .catch(() => ({ ok: false, error: "Sin conexión" }));
  hideLoading();
  posState.enviando = false;

  if (!res.ok) { renderTicket(); toast("❌ " + (res.error || "Error")); return; }

  toast(`✅ ${numero} · ${fmt(total)}`);
  posState.numTicket++;
  document.getElementById("tk-panel").classList.remove("open");
  tkLimpiar();
  loadPedidosHoy();
}

// ── Navegación ────────────────────────────────────────────────
function posIrAdmin() {
  // El PIN ya validado en esta caja también sirve para entrar al panel admin.
  localStorage.setItem("maddre_pos_pin", state.posPin || "1");
  localStorage.setItem("maddre_pos_nombre", state.adminNombre || "");
  window.location.href = "admin.html";
}

// ── Tickets de hoy (panel persistente) ────────────────────────
async function loadPedidosHoy() {
  const listEl = document.getElementById("pos-pedidos-hoy-list");
  const resumenEl = document.getElementById("pos-pedidos-hoy-resumen");
  if (!listEl) return;
  renderBaileys();
  const sumRes = await api("getDaySummary", { pin: state.posPin || "", adminPassword: state.adminPass || "" })
    .catch(() => ({ ok: false }));
  if (!sumRes.ok) {
    listEl.innerHTML = "<p style='color:var(--text-lt);font-size:.82rem'>Google no responde, reintentando…</p>";
    clearTimeout(window._reintentoHoy);
    window._reintentoHoy = setTimeout(loadPedidosHoy, 5000);
    if (resumenEl) resumenEl.textContent = "";
    const topEl = document.getElementById("pos-top-productos");
    if (topEl && topEl.textContent.includes("Cargando")) topEl.innerHTML = "<p style='color:var(--text-lt);font-size:.82rem'>Sin conexión</p>";
    loadHistoricoProductos();
    return;
  }
  if (resumenEl) {
    resumenEl.textContent = `${sumRes.ventasHoy} venta(s) · ${fmt(sumRes.totalHoy)} hoy`;
  }
  // Próximo número: el mayor entre "ventas de hoy + 1" y el último TICKET NN visto + 1
  // (así no se repite aunque se haya borrado alguno, ni si hay dos cajas abiertas).
  const maxVisto = (sumRes.ultimas || []).reduce((m, v) => {
    const match = String(v.sector || "").match(/TICKET\s+(\d+)/i);
    return match ? Math.max(m, Number(match[1])) : m;
  }, 0);
  posState.numTicket = Math.max(posState.numTicket, (sumRes.ventasHoy || 0) + 1, maxVisto + 1);
  renderTicket();
  renderPedidosHoyList(sumRes.ultimas || []);
  renderTopProductos(sumRes.ultimas || [], sumRes.ventasHoy || 0);
  actualizarBaileys(sumRes.ultimas || [], sumRes.ventasHoy || 0);
  loadHistoricoProductos();
}

// ── Botella de Baileys ────────────────────────────────────────
// Cuenta los productos con "BAILEYS" en el nombre vendidos desde que se abrió
// la botella. Cada día guarda cuántos se vendieron hoy (sale de los tickets de
// hoy), así si se edita o borra un ticket el número se corrige solo.
// Se guarda en este celular (localStorage), no en la hoja.
const BAILEYS_KEY = "maddre_baileys";
const hoyBogota = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Bogota" });

function baileysEstado() {
  let e = null;
  try { e = JSON.parse(localStorage.getItem(BAILEYS_KEY) || "null"); } catch (err) {}
  if (!e || typeof e !== "object") e = {};
  if (!e.inicio) e.inicio = "2026-12-07";        // primera botella: desde el 7 dic 2026
  if (!(e.ml > 0)) e.ml = 750;                    // tamaño de la botella (ml)
  if (!(e.mlPorCafe > 0)) e.mlPorCafe = 30;       // Baileys por capuchino (ml)
  if (!e.dias || typeof e.dias !== "object") e.dias = {};
  if (!Array.isArray(e.historial)) e.historial = [];
  if (!(e.baseInicio >= 0)) e.baseInicio = 0;     // ya vendidos el día que se abrió (botella anterior)
  return e;
}
function baileysGuardar(e) { try { localStorage.setItem(BAILEYS_KEY, JSON.stringify(e)); } catch (err) {} }

function contarBaileys(ventas) {
  return calcularTopProductos(ventas)
    .filter(p => p.nombre.toUpperCase().includes("BAILEYS"))
    .reduce((t, p) => t + p.cant, 0);
}

function baileysVendidos(e) {
  return Object.entries(e.dias).reduce((t, [dia, n]) => {
    if (dia < e.inicio) return t;
    return t + Math.max(0, (Number(n) || 0) - (dia === e.inicio ? e.baseInicio : 0));
  }, 0);
}

function actualizarBaileys(ventas, ventasHoy) {
  const e = baileysEstado();
  const hoy = hoyBogota();
  const n = contarBaileys(ventas);
  const completo = ventas.length >= ventasHoy;
  // Si Google no mandó todos los tickets de hoy, no bajar el número ya visto.
  e.dias[hoy] = completo ? n : Math.max(Number(e.dias[hoy]) || 0, n);
  e.hoyVisto = n;
  // Solo se guardan los días de la botella actual.
  Object.keys(e.dias).forEach(d => { if (d < e.inicio) delete e.dias[d]; });
  baileysGuardar(e);
  renderBaileys();
}

function renderBaileys() {
  const el = document.getElementById("pos-baileys");
  if (!el) return;
  const e = baileysEstado();
  const hoy = hoyBogota();
  const fechaBonita = d => new Date(d + "T12:00:00").toLocaleDateString("es-CO", { weekday: "short", day: "numeric", month: "short" });
  const alcanza = Math.floor(e.ml / e.mlPorCafe);
  const vendidos = baileysVendidos(e);
  const usados = vendidos * e.mlPorCafe;
  const quedanMl = Math.max(0, e.ml - usados);
  const quedanCafes = Math.floor(quedanMl / e.mlPorCafe);
  const pct = Math.max(0, Math.min(100, Math.round(quedanMl / e.ml * 100)));
  const color = quedanCafes <= 3 ? "#C0392B" : quedanCafes <= 8 ? "#D68910" : "#6B8E4E";
  const antes = hoy < e.inicio;
  const ultima = e.historial[e.historial.length - 1];
  el.innerHTML = `
    <p class="pos-pedidos-hoy-resumen" style="margin:.2rem 0 .7rem;color:var(--text-lt)">
      Botella de ${e.ml} ml · ${e.mlPorCafe} ml por capuchino · abierta ${antes ? "desde el" : "el"} ${fechaBonita(e.inicio)}
    </p>
    ${antes ? `<p style="font-size:.85rem;margin:0 0 .6rem">Empieza a contar el ${fechaBonita(e.inicio)}.</p>` : ""}
    <div style="display:flex;gap:.5rem;text-align:center;margin-bottom:.7rem">
      <div style="flex:1"><p style="font-size:1.5rem;font-weight:700;margin:0">${vendidos}</p><p style="font-size:.72rem;color:var(--text-lt);margin:0">vendidos</p></div>
      <div style="flex:1"><p style="font-size:1.5rem;font-weight:700;margin:0;color:${color}">${quedanCafes}</p><p style="font-size:.72rem;color:var(--text-lt);margin:0">quedan</p></div>
      <div style="flex:1"><p style="font-size:1.5rem;font-weight:700;margin:0">${alcanza}</p><p style="font-size:.72rem;color:var(--text-lt);margin:0">alcanza en total</p></div>
    </div>
    <div style="height:12px;border-radius:6px;background:#eee;overflow:hidden">
      <div style="height:100%;width:${pct}%;background:${color}"></div>
    </div>
    <p style="font-size:.78rem;color:var(--text-lt);margin:.35rem 0 .7rem">Usados ${usados} ml · quedan ${quedanMl} ml (${pct}%)</p>
    ${quedanCafes <= 3 && !antes ? `<p style="font-size:.85rem;font-weight:600;color:${color};margin:0 0 .6rem">⚠️ Ya casi se acaba: compra otra botella.</p>` : ""}
    ${ultima ? `<p style="font-size:.8rem;margin:0 0 .6rem">Botella anterior (${fechaBonita(ultima.inicio)} → ${fechaBonita(ultima.fin)}): <strong>${ultima.cafes} capuchinos</strong></p>` : ""}
    <div style="display:flex;gap:.5rem;flex-wrap:wrap">
      <button class="btn-link" onclick="baileysBotellaNueva()">🍾 Abrí botella nueva</button>
      <button class="btn-link" onclick="baileysAjustar()">⚙️ Cambiar ml</button>
    </div>`;
}

function baileysBotellaNueva() {
  const e = baileysEstado();
  const hoy = hoyBogota();
  const vendidos = hoy < e.inicio ? 0 : baileysVendidos(e);
  if (!confirm(`¿Abriste una botella nueva de Baileys?\n\nLa botella que se acaba alcanzó para ${vendidos} capuchinos. El contador vuelve a empezar desde ya.`)) return;
  if (hoy >= e.inicio) e.historial.push({ inicio: e.inicio, fin: hoy, cafes: vendidos });
  e.inicio = hoy;
  e.baseInicio = Number(e.dias[hoy]) || 0;   // lo de hoy hasta ahora fue de la botella anterior
  Object.keys(e.dias).forEach(d => { if (d < hoy) delete e.dias[d]; });
  baileysGuardar(e);
  renderBaileys();
  toast("🍾 Botella nueva: contador en cero");
}

function baileysAjustar() {
  const e = baileysEstado();
  const ml = parseInt(prompt("¿De cuántos ml es la botella?", e.ml), 10);
  if (!(ml > 0)) return;
  const porCafe = parseInt(prompt("¿Cuántos ml de Baileys lleva cada capuchino?", e.mlPorCafe), 10);
  if (!(porCafe > 0)) return;
  e.ml = ml; e.mlPorCafe = porCafe;
  baileysGuardar(e);
  renderBaileys();
}

// ── Histórico por producto (últimos 30 días) ──────────────────
// Usa "vendidos" de getProducts (unidades de los últimos 30 días). Se vuelve
// a pedir en cada actualización sin tocar el orden de los botones de la caja.
// $ = unidades × precio actual del CONFIG (aproximado).
async function loadHistoricoProductos() {
  const el = document.getElementById("pos-historico-productos");
  if (!el) return;
  const res = await api("getProducts").catch(() => ({ ok: false }));
  if (!res.ok) {
    if (!el.children.length || el.textContent.includes("Cargando")) {
      el.innerHTML = "<p style='color:var(--text-lt);font-size:.82rem'>Sin conexión</p>";
    }
    return;
  }
  const lista = (res.productos || [])
    .map(p => ({ nombre: p.nombre, cant: Number(p.vendidos) || 0, total: (Number(p.vendidos) || 0) * (Number(p.precio) || 0) }))
    .filter(p => p.cant > 0)
    .sort((a, b) => b.cant - a.cant || b.total - a.total);
  renderListaProductos(el, lista, "Sin ventas en los últimos 30 días");
}

function renderListaProductos(el, lista, vacio) {
  if (!lista.length) {
    el.innerHTML = `<p style='color:var(--text-lt);font-size:.82rem'>${vacio}</p>`;
    return;
  }
  el.innerHTML = "";
  lista.forEach((item, i) => {
    const row = document.createElement("div");
    row.className = "dia-pedido-row pos-top-row";
    row.innerHTML = `
      <span class="pos-top-pos">${i + 1}</span>
      <p class="dia-pedido-prod" style="flex:1;min-width:0"></p>
      <span class="pos-top-cant">${item.cant} und</span>
      <span class="dia-pedido-total pos-top-total">${fmt(item.total)}</span>`;
    row.querySelector(".dia-pedido-prod").textContent = item.nombre;
    el.appendChild(row);
  });
}

// ── Lo más vendido hoy ────────────────────────────────────────
// Suma por línea de cada ticket (no por número de ticket, que puede repetirse).
// "$" = cantidad × precio actual del CONFIG; si el ticket tiene un solo producto
// se usa el total cobrado en ese ticket.
function calcularTopProductos(ventas) {
  const mapa = {};
  ventas.forEach(v => {
    const lineas = [];
    String(v.productos || "").split(",").map(s => s.trim()).filter(Boolean).forEach(part => {
      const match = part.match(/^(.+?)\s+x(\d+)$/i);
      const base = (match ? match[1] : part).replace(/\s*\([^)]*\)\s*$/, "").trim();
      const prod = posState.productos.find(p => p.nombre.toUpperCase() === base.toUpperCase());
      lineas.push({
        nombre: prod ? prod.nombre : base.toUpperCase(),
        cant: match ? (parseInt(match[2], 10) || 1) : 1,
        precio: prod ? prod.precio : 0,
      });
    });
    const unico = lineas.length > 0 && lineas.every(l => l.nombre === lineas[0].nombre);
    lineas.forEach(l => {
      const item = mapa[l.nombre] || (mapa[l.nombre] = { nombre: l.nombre, cant: 0, total: 0 });
      item.cant += l.cant;
      item.total += unico ? 0 : l.cant * l.precio;
    });
    if (unico) mapa[lineas[0].nombre].total += Number(v.total) || 0;
  });
  return Object.values(mapa).sort((a, b) => b.cant - a.cant || b.total - a.total);
}

function renderTopProductos(ventas, ventasHoy) {
  const el = document.getElementById("pos-top-productos");
  if (!el) return;
  const top = calcularTopProductos(ventas);
  renderListaProductos(el, top, "Sin ventas aún hoy");
  if (!top.length) return;
  if (ventas.length < ventasHoy) {
    const nota = document.createElement("p");
    nota.style.cssText = "color:var(--text-lt);font-size:.72rem;margin-top:.4rem";
    nota.textContent = `Calculado con ${ventas.length} de ${ventasHoy} tickets de hoy.`;
    el.appendChild(nota);
  }
}

function renderPedidosHoyList(ultimas) {
  const listEl = document.getElementById("pos-pedidos-hoy-list");
  if (!listEl) return;
  if (!ultimas.length) {
    listEl.innerHTML = "<p style='color:var(--text-lt);font-size:.82rem'>Sin ventas aún hoy</p>";
    return;
  }
  listEl.innerHTML = "";
  ultimas.forEach(v => {
    const row = document.createElement("div");
    row.className = "dia-pedido-row";
    row.innerHTML = `
      <div style="flex:1;min-width:0">
        <p class="dia-pedido-sub" style="font-weight:600"></p>
        <p class="dia-pedido-prod"></p>
      </div>
      <div style="text-align:right;flex-shrink:0;display:flex;flex-direction:column;align-items:flex-end;gap:.15rem">
        <p class="dia-pedido-total">${fmt(v.total)}</p>
        <p class="dia-pedido-hora">${v.hora}</p>
        ${v.id ? `
          <div style="display:flex;gap:.4rem">
            <button class="pos-pedido-edit-btn">✏️ Editar</button>
            <button class="pos-pedido-del-btn">🗑</button>
          </div>` : ""}
      </div>`;
    row.querySelector(".dia-pedido-sub").textContent = v.sector || "—";
    row.querySelector(".dia-pedido-prod").textContent = v.productos;
    row.querySelector(".pos-pedido-edit-btn")?.addEventListener("click", () => tkEditarVenta(v.id, v.productos));
    row.querySelector(".pos-pedido-del-btn")?.addEventListener("click", () => posEliminarVenta(v.id, v.sector, v.productos));
    listEl.appendChild(row);
  });
}

async function posEliminarVenta(id, numero, productos) {
  if (!confirm(`¿Borrar ${numero || "este ticket"}?\n${productos}`)) return;
  showLoading();
  const res = await api("eliminarVenta", { id, pin: state.posPin || "" });
  hideLoading();
  if (!res.ok) { toast("❌ " + (res.error || "Error")); return; }
  toast("🗑 Ticket eliminado");
  await loadPedidosHoy();
}

// ── Editar un ticket ya facturado ─────────────────────────────
// Parsea "TINTO x2, LATTE x1" (también acepta el formato viejo con variedad
// "ROLLITO DE CANELA (NUTELLA) x1", que se suma al producto base).
function parsearProductosStr(str) {
  const ticket = {};
  String(str || "").split(",").map(s => s.trim()).filter(Boolean).forEach(part => {
    const match = part.match(/^(.+?)\s+x(\d+)$/i);
    if (!match) return;
    const nombre = match[1].replace(/\s*\([^)]*\)\s*$/, "").trim();
    const prod = posState.productos.find(p => p.nombre.toUpperCase() === nombre.toUpperCase());
    if (!prod) return;
    ticket[prod.nombre] = (ticket[prod.nombre] || 0) + (parseInt(match[2], 10) || 1);
  });
  return ticket;
}

function tkEditarVenta(id, productosStr) {
  if (!id) { toast("❌ Esta venta no tiene ID"); return; }
  posState.editandoId = id;
  posState.ticket = parsearProductosStr(productosStr);
  document.getElementById("tk-paga").value = "";
  document.getElementById("tk-panel").classList.add("open");
  renderTicket();
  document.querySelector(".tk-grid-wrap")?.scrollTo({ top: 0, behavior: "smooth" });
}

async function tkGuardarEdicion() {
  const id = posState.editandoId;
  posState.enviando = true;
  showLoading();
  const res = await api("editarVenta", { id, productos: tkProductosStr(), total: tkTotal(), pin: state.posPin || "" })
    .catch(() => ({ ok: false, error: "Sin conexión" }));
  hideLoading();
  posState.enviando = false;
  if (!res.ok) { renderTicket(); toast("❌ " + (res.error || "Error")); return; }
  toast("✅ Ticket actualizado");
  tkCancelarEdicion();
  await loadPedidosHoy();
}

function tkCancelarEdicion() {
  posState.editandoId = null;
  document.getElementById("tk-panel").classList.remove("open");
  tkLimpiar();
}
