/**
 * riokuroxi — https://github.com/riokuroxi-svg
 * Copyright (C) 2026 riokuroxi-svg
 * SPDX-License-Identifier: AGPL-3.0-only
 * Parte portada de Shin-MD (https://github.com/riokuroxi-svg/Shin-MD)
 *
 * .kanshi — panel interno del motor Kanshi (única salida visible, solo el dueño).
 *
 * Kanshi nunca habla con los usuarios: este comando es la excepción de
 * observación para el dueño: estado, métricas, bitácora, limpieza manual,
 * prueba del motor y marcado de fallos (alimentan la autogestión).
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

/** Líneas `Campo │ Valor` alineadas: el texto plano es el formato que siempen
 *  funciona en cualquier cliente, y el dueño lo lee en el teléfono. */
function filas(pares) {
  const ancho = Math.max(...pares.map(([c]) => String(c).length));
  return pares.map(([c, v]) => `${String(c).padEnd(ancho)} │ ${v}`).join("\n");
}

/**
 * Reentreno dirigido en JS (el camino soportado en este repositorio, donde no
 * se publica el pipeline Python del autoloop). Requiere el respaldo local del
 * modelo; si falta, el script lo dice y no escribe nada.
 */
function reentrenarJs() {
  const script = path.join(RAIZ, "scripts", "kanshi-entrenar.mjs");
  const r = spawnSync(process.execPath, [script], {
    cwd: RAIZ,
    encoding: "utf8",
    timeout: 20 * 60_000,
    maxBuffer: 4 * 1024 * 1024,
  });
  if (r.error) return `No pude ejecutar el reentreno JS: ${r.error.message}`;
  const salida = `${r.stdout || ""}${r.stderr || ""}`.trim();
  const lineas = salida.split("\n").slice(-12).join("\n");
  return `Reentreno JS (salida ${r.status ?? "?"}).\n${lineas || "sin salida"}`;
}

export default {
  command: ["kanshi", "監視"],
  isOwner: true,

  async execute(ctx) {
    const { enviartexto } = ctx;
    const kanshi = ctx.obtenerKanshi?.();
    if (!kanshi) return enviartexto("Kanshi no está inicializado en este arranque.");

    const args = ctx.args || [];
    const sub = String(args[0] || "estado").toLowerCase();

    // Interruptor POR GRUPO (apagado por defecto). Al encenderlo, Kanshi solo
    // borra en silencio enlaces de estafa confirmados (Telegram/TikTok/
    // cripto/acortadores raros); los comandos de descarga (.play, .tiktok,
    // .fb…) están exentos siempre. Sin strikes ni expulsiones.
    if (sub === "on" || sub === "off" || sub === "grupo") {
      const { db, from, sock } = ctx;
      if (!String(from).endsWith("@g.us")) {
        return enviartexto("El interruptor de Kanshi es por grupo: úsalo dentro del grupo donde quieres el filtro.");
      }
      if (!db.chats[from]) db.chats[from] = {};
      if (sub === "on") db.chats[from].kanshi = true;
      if (sub === "off") db.chats[from].kanshi = false;
      const encendido = db.chats[from].kanshi === true;
      const cuerpo = `監視 Kanshi — filtro por grupo\n\nEstado en este grupo: *${encendido ? "✅ ENCENDIDO" : "⏸ APAGADO"}*\n\nAl encenderlo solo borra en silencio enlaces de estafa confirmados (Telegram/TikTok/cripto/acortadores raros). Los comandos de descarga (.play, .tiktok, .fb…) nunca se tocan. Sin strikes ni expulsiones.\n\n_Úsalo solo en grupos que administres._`;
      try {
        const { enviarConBotones, rapido } = await import("../../lib/botones.js");
        await enviarConBotones(sock, from, {
          texto: cuerpo, titulo: "監視 Kanshi", pie: "Filtro por grupo · apagado por defecto",
          botones: [rapido("✅ Encender en este grupo", "kanshi on"), rapido("⏸ Apagar", "kanshi off")],
          cita: ctx.m,
        });
        return;
      } catch { return enviartexto(cuerpo); }
    }

    if (sub === "estado") {
      const e = kanshi.estado();
      const r = kanshi.ops.ultimoResumen?.();
      return enviartexto(
        "監視 Kanshi — estado\n" +
        filas([
          ["Motor", `${e.motor} · modelo v${e.versionModelo ?? "?"}`],
          ["Tareas", e.tareas.join(", ") || "-"],
          ["Filtros silenciosos", `${e.filtros} (strikes máx ${kanshi.cfg.filtros.maxWarns}, kicks máx ${kanshi.cfg.filtros.maxKicksPorHoraGrupo}/h por grupo)`],
          ["Operaciones", `${e.ops} cada ${kanshi.cfg.ops.intervaloMin} min · válvula purga ${kanshi.cfg.ops.maxBorradosPorCiclo}/ciclo`],
          ["Instancia", e.instancia],
          ["Caché de decisiones", `${e.cache} entradas`],
          ["Dedupe", `${e.dedupe} ids`],
          ["Strikes", `${e.strikes.usuarios} usuarios en ${e.strikes.grupos} grupos`],
          ["Config", e.avisosConfig?.length ? `⚠️ ${e.avisosConfig.join(" · ")}` : "sin avisos"],
          ["Último ciclo", r ? `${r.ts} — ${r.resumen}${r.disco_libre_mb != null ? ` · disco libre ${r.disco_libre_mb} MB` : ""}` : "aún ninguno"],
          ["Bitácora", kanshi.bitacora.archivo],
        ]),
      );
    }

    if (sub === "metricas") {
      const m = kanshi.metricas.snapshot();
      const acciones = Object.entries(m.acciones).map(([t, a]) => `${t}: ${a.delete} borrados, ${a.kick} expulsiones`).join(" · ") || "ninguna";
      return enviartexto(
        "監視 Kanshi — métricas (desde el arranque)\n" +
        filas([
          ["Uptime", `${m.uptimeS}s`],
          ["Procesados", String(m.procesados)],
          ["Acciones", acciones],
          ["Reviews (dudosos sin sanción)", String(m.reviews)],
          ["Inocentes", String(m.inocentes)],
          ["Caché (aciertos)", String(m.cacheAciertos)],
          ["Duplicados ignorados", String(m.duplicados)],
          ["Kicks contenidos por válvula", String(m.valvulasKick)],
          ["Errores", String(m.errores)],
          ["Latencia decisión", `media ${m.latenciaMs.media} ms · p50 ${m.latenciaMs.p50} ms · p95 ${m.latenciaMs.p95} ms`],
          ["Ciclos ops", String(m.ciclosOps)],
          ["Ops totales", `temps ${m.opsTotales.temporalesBorrados} · descargas ${m.opsTotales.descargasBorradas} · respaldos ${m.opsTotales.sesionesRespaldadas} · logs ${m.opsTotales.logsRotados}`],
          ["Ejecución anterior", m.historico ? `${m.historico.ts} — ${m.historico.procesados} procesados` : "sin histórico"],
        ]) +
        `\n\ndistribución de probs (deriva global): [${m.histProbs.join(", ")}]` +
        `\nsilent_delete: ${Object.entries(m.silentDeletes).map(([t, n]) => `${t}:${n}`).join(" · ") || "ninguno"}` +
        ` · feedback TP: ${Object.entries(m.feedbackTP).map(([t, n]) => `${t}:${n}`).join(" · ") || "-"}` +
        ` · FP: ${Object.entries(m.feedbackFP).map(([t, n]) => `${t}:${n}`).join(" · ") || "-"}` +
        (Object.keys(m.histProbsPorTarea || {}).length
          ? `\n\nderiva por tarea: ${Object.entries(m.histProbsPorTarea).map(([t, v]) => `${t}=[${v.join(",")}]`).join(" · ")}`
          : ""),
      );
    }

    if (sub === "bitacora") {
      const n = Math.min(30, Number(args[1]) || 10);
      const list = kanshi.bitacora.ultimas(n);
      if (!list.length) return enviartexto("Bitácora vacía.");
      return enviartexto(list.map((e) =>
        `${e.ts.slice(11, 19)} [${e.dominio}/${e.accion}] p=${e.prob} ${e.route}${e.ejecutado ? " ✔" : ""} — ${String(e.route_reason).slice(0, 70)}`
      ).join("\n"));
    }

    if (sub === "limpiar") {
      const r = kanshi.cicloOps();
      if (!r) return enviartexto("El ciclo falló; revisa la bitácora.");
      return enviartexto(
        `Ciclo ejecutado (${r.duracion_ms} ms)\n${r.resumen}\n` +
        `temps: ${r.temporales.revisados} revisados, ${r.temporales.borrados} borrados, ${r.temporales.zona_gris} en zona gris\n` +
        `descargas: ${r.descargas.revisados} revisadas, ${r.descargas.borrados} borradas\n` +
        `sesiones: ${r.sesiones.sanas}/${r.sesiones.verificadas} sanas, ${r.sesiones.respaldos} respaldos, ${r.sesiones.restauradas} restauradas`,
      );
    }

    if (sub === "probar") {
      const entrada = args.slice(1).join(" ");
      if (!entrada) return enviartexto("Uso: .kanshi probar <texto>");
      if (!kanshi.runtime.backendImpl) return enviartexto("Motor no cargado.");
      const out = await kanshi.runtime.decide(entrada);
      return enviartexto(
        Object.entries(out.answers).map(([t, a]) =>
          `${t}: p=${a.prob} ${a.yes ? "SÍ" : "no"} set={${a.prediction_set.join(",")}} ${a.route}\n  ${a.route_reason}`
        ).join("\n") + `\n(OOD: ${out.unbound}, dist ${out.ood_distance})`,
      );
    }

    if (sub === "feedback") {
      // Uso: .kanshi feedback <si|no> <texto...>
      // Cierra el bucle de deriva: escribe la cola feedback.jsonl (consumida por
      // el reentreno) y marca el caso como TP (si) o FP (no).
      const marca = String(args[1] || "").toLowerCase();
      const entrada = args.slice(2).join(" ");
      if (!["si", "no", "1", "0", "s", "n"].includes(marca)) return enviartexto("Uso: .kanshi feedback <si|no> <texto>");
      if (!entrada) return enviartexto("Uso: .kanshi feedback <si|no> <texto>");
      const tarea = kanshi.cfg.filtros.tareas[0] || "default";
      const etiqueta = (marca === "si" || marca === "1" || marca === "s") ? 1 : 0;
      const r = kanshi.enviarFeedback({ texto: entrada, tarea, etiqueta });
      if (!r.ok) return enviartexto(`Feedback no registrado: ${r.razon}`);
      return enviartexto(`Feedback registrado en ${r.ruta} (tarea: ${tarea}, etiqueta: ${etiqueta === 1 ? "TP" : "FP"}).`);
    }

    if (sub === "reentrenar") {
      // Sin el pipeline Python (no publicado en este repo), el camino soportado
      // es el reentreno dirigido en JS.
      if (kanshi.autoloop.disponible === false) return enviartexto(reentrenarJs());
      const r = kanshi.autoloop.ejecutarReentreno(true);
      if (!r.ok) return enviartexto(`Reentreno no ejecutado: ${r.razon}`);
      const res = r.res || {};
      const auc = res.auc ? `AUC ${res.auc.base?.toFixed?.(3) ?? res.auc.base}→${res.auc.new?.toFixed?.(3) ?? res.auc.new}` : "";
      return enviartexto(`Reentreno ${res.accepted ? "ACEPTADO" : "RECHAZADO"} (guardia A/B).\n  ${res.reason || ""}${auc ? `\n  ${auc}` : ""}`);
    }

    if (sub === "autoloop") {
      const ac = String(args[1] || "estado").toLowerCase();
      if (ac === "on" || ac === "off") {
        const v = ac === "on";
        kanshi.autoloop.setActivado(v);
        return enviartexto(`Autoloop: scheduler ${v ? "ACTIVADO" : "APAGADO"} (kill switch).`);
      }
      const e = kanshi.autoloop.estadoPanel();
      return enviartexto([
        "監視 Kanshi — autoloop",
        `incluido: ${e.disponible ? "sí (pipeline Python)" : "no — reentrena con node scripts/kanshi-entrenar.mjs"}`,
        `activado: ${e.activado ? "sí" : "NO (kill switch)"} · modo: ${e.modo} · ventana: ${e.ventana}`,
        `dentro de ventana: ${e.dentro_ventana ? "sí" : "NO"} · cooldown pasado: ${e.cooldown_pasado ? "sí" : "NO"}`,
        `recursos: disco ${e.recursos.free != null ? e.recursos.free + "MB" : "?"} · RAM ${e.recursos.ram != null ? e.recursos.ram + "MB" : "?"} ${e.recursos.ok ? "(suficiente)" : "(insuficiente: " + (e.recursos.falta || []).join(", ") + ")"}`,
        `último reentreno: ${e.ultimo_train} — ${e.ultimo_razon}`,
        `ejecuciones: ${e.ejecuciones} · repo: ${e.repo_root}`,
      ].join("\n"));
    }

    if (sub === "reset") {
      const objetivo = String(args[1] || "").trim();
      if (!objetivo) return enviartexto("Uso: .kanshi reset <usuario> (en el grupo donde estés)");
      return enviartexto(
        kanshi.strikes.reset(ctx.from, objetivo)
          ? `Strikes de ${objetivo} reseteados.`
          : `Sin strikes registrados para ${objetivo} en este grupo.`,
      );
    }

    if (sub === "on" || sub === "off") {
      const activar = sub === "on";
      kanshi.cfg.filtros.activos = activar;
      kanshi.cfg.ops.activas = activar;
      kanshi.bitacora.log("nucleo", "toggle", "filtros+ops", 1, "auto",
        `filtros y operaciones ${activar ? "ACTIVADOS" : "APAGADOS"} por el dueño`, true);
      return enviartexto(`Kanshi: filtros y operaciones ${activar ? "ACTIVADOS" : "APAGADOS"}.`);
    }

    return enviartexto("Subcomandos: estado | metricas | bitacora [n] | limpiar | probar <texto> | reset <usuario> | feedback <si|no> <texto> | reentrenar | autoloop [on|off|estado] | on | off");
  },
};
