// Perfil estilo tracker/HLTV de qualquer Riot ID (v56), com ou sem equipe no ValReport. Os dados vêm na hora da
// HenrikDev pelo /api/jogador (Vercel), que confere login, privacidade e ritmo no banco. O navegador guarda o
// resultado por 10 minutos; "Sincronizar" busca de novo. Todo nick (encontros e placares) abre o perfil da pessoa.

import { esc, icone, imagem, imgCard, nomeTier, relativo, dataHora, ler, guardar } from "./util.js";
import { token } from "./nuvem.js";

const CDN = "https://media.valorant-api.com";
const TIERS_UUID = "03621f52-342b-cf4e-4f86-9350a49c6d04";
const FILAS = [["competitive", "Competitivo"], ["premier", "Premier"], ["unrated", "Sem classificação"], ["todas", "Todas"]];
const VALIDADE_MS = 10 * 60 * 1000;

export const urlRiot = (riot) => `#/u/${encodeURIComponent(riot)}`;
const imgAg = (id) => (id ? `${CDN}/agents/${id}/displayicon.png` : null);
const imgRankId = (tier) => (tier ? `${CDN}/competitivetiers/${TIERS_UUID}/${tier}/smallicon.png` : null);
const imgRankGrande = (tier) => (tier ? `${CDN}/competitivetiers/${TIERS_UUID}/${tier}/largeicon.png` : null);
const imgMapa = (id) => (id && /^[0-9a-f-]{36}$/i.test(id) ? `${CDN}/maps/${id}/listviewicon.png` : null);
const imgArma = (id) => (id && /^[0-9a-f-]{36}$/i.test(id) ? `${CDN}/weapons/${id}/killstreamicon.png` : null);
const n0 = (v) => (v == null ? "—" : Number(v).toLocaleString("pt-BR"));
const n2 = (v) => (v == null ? "—" : Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const pc = (v) => (v == null ? "—" : `${Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`);
const cls = (v, bom, ruim) => (v == null ? "" : v >= bom ? "bom" : v < ruim ? "ruim" : "");
const nomeRiot = (riot) => esc(String(riot).split("#")[0]);
const tagRiot = (riot) => esc(String(riot).split("#")[1] || "");
const linkRiot = (riot, extra = "") => `<a class="trk-nick" href="${urlRiot(riot)}"${extra}>${nomeRiot(riot)}<small>#${tagRiot(riot)}</small></a>`;

// ---------- Dados ----------
const chave = (riot, fila) => `tracker.${riot.toLowerCase()}|${fila}`;
export async function buscarTracker(riot, fila = "competitive", sync = false) {
  if (!sync) {
    const g = ler(chave(riot, fila), null);
    if (g?.em && Date.now() - g.em < VALIDADE_MS && g.dados?.ok) return g.dados;
  }
  const t = await token();
  const r = await fetch(`/api/jogador?riot=${encodeURIComponent(riot)}&fila=${encodeURIComponent(fila)}${sync ? `&sync=1&_=${Date.now()}` : ""}`,
    { headers: { Authorization: `Bearer ${t || ""}` } });
  const d = await r.json().catch(() => null);
  if (!d) return { ok: false, motivo: `O servidor não respondeu (${r.status}).` };
  if (d.ok) guardar(chave(riot, fila), { em: Date.now(), dados: d });
  return d;
}

// ---------- Pedaços ----------
function cabecalho(d) {
  const c = d.conta, e = d.elo?.atual;
  return `<section class="perfil-capa">
    <div class="perfil-capa__fundo">${c.card ? imagem(imgCard(c.card, "wideart"), "", "", "") : ""}</div>
    <div class="perfil-capa__conteudo">
      <span class="perfil-capa__avatar">${imagem(imgCard(c.card), "", "", c.riot)}</span>
      <div class="perfil-capa__texto">
        <h1>${nomeRiot(c.riot)}<span class="trk-tag">#${tagRiot(c.riot)}</span></h1>
        <p class="perfil-capa__sub">${c.nivel ? `<span>Nível ${esc(c.nivel)}</span>` : ""}${c.regiao ? `<span>${esc(String(c.regiao).toUpperCase())}</span>` : ""}
          ${e?.tier ? `<span class="trk-capa-elo">${imagem(imgRankId(e.tier), "", "", "")}${esc(nomeTier(e.nome))}</span>` : ""}</p>
        <p class="suave pequeno">Sem conta no ValReport · dados públicos da Riot pela HenrikDev</p>
      </div>
    </div></section>`;
}

function barraTopo(riot, fila, d) {
  return `<div class="trk-barra">
      <div class="chips" role="group" aria-label="Fila">${FILAS.map(([k, t]) => `<button type="button" class="chip${k === fila ? " ativo" : ""}" data-trk-fila="${k}" aria-pressed="${k === fila}">${t}</button>`).join("")}</div>
      <div class="trk-sync"><span class="suave pequeno" data-trk-quando>${d?.gerado_em ? `Atualizado ${esc(relativo(d.gerado_em))}` : ""}</span>
        <button type="button" class="botao-secundario botao-mini" data-trk-sync>${icone("atualizar")} Sincronizar</button></div>
    </div>`;
}

function blocoElo(d) {
  const e = d.elo;
  if (!e) return "";
  const card = (rot, tier, nome, sub) => `<div class="trk-elo">${tier ? imagem(imgRankGrande(tier), "", "", "") : `<span class="trk-elo__vazio">${icone("escudo")}</span>`}
      <div><small>${rot}</small><strong>${esc(nome ? nomeTier(nome) : "Sem rank")}</strong>${sub ? `<span class="suave pequeno">${sub}</span>` : ""}</div></div>`;
  const mud = e.atual.mudanca;
  return `<div class="trk-elos">
      ${card("Elo atual", e.atual.tier, e.atual.nome, e.atual.rr != null ? `${e.atual.rr} RR${mud ? ` · <b class="${mud > 0 ? "bom" : "ruim"}">${mud > 0 ? "+" : ""}${mud}</b> na última` : ""}` : e.atual.faltam ? `faltam ${e.atual.faltam} partidas` : "")}
      ${card("Pico", e.pico.tier, e.pico.nome, e.pico.temporada ? `temporada ${esc(e.pico.temporada.toUpperCase())}` : "")}
    </div>`;
}

function blocoGeral(d) {
  const g = d.leve?.geral, a = d.completo?.avancado;
  if (!g?.n) return "";
  const t = (rot, val, sub = "", c = "") => `<div class="trk-num"><small>${rot}</small><b class="${c}">${val}</b>${sub ? `<span>${sub}</span>` : ""}</div>`;
  return `<section class="cartao trk-geral">
      <div class="cartao__titulo"><h3>Visão geral</h3><small class="suave">últimas ${g.n} partidas</small></div>
      <div class="trk-nums">
        ${t("Vitórias", pc(g.vit), `${g.v}V ${g.n - g.v}D`, cls(g.vit, 55, 45))}
        ${t("K/D", n2(g.kd), `${n0(g.k)} / ${n0(g.d)}`, cls(g.kd, 1.1, 0.9))}
        ${t("KDA", n2(g.kda))}
        ${t("ACS", n0(g.acs), "", cls(g.acs, 230, 180))}
        ${t("ADR", n0(g.adr), "", cls(g.adr, 150, 120))}
        ${t("HS%", pc(g.hs), "", cls(g.hs, 25, 15))}
        ${t("Abates/round", n2(g.kpr))}
      </div>
      ${a ? `<h4 class="trk-sub">Estilo HLTV <small class="suave">últimas ${d.completo.n} partidas · ${n0(d.completo.rounds)} rounds</small></h4>
      <div class="trk-nums">
        ${t("Rating", n2(a.rating), "estilo HLTV 1.0", cls(a.rating, 1.1, 0.9) + " trk-rating")}
        ${t("KAST", pc(a.kast), "rounds com impacto", cls(a.kast, 72, 65))}
        ${t("Primeiro duelo", pc(a.primeiroDuelo), `${a.fk} FK · ${a.fd} FD`, cls(a.primeiroDuelo, 55, 45))}
        ${t("Multi-kills", n0(a.mk.k2 + a.mk.k3 + a.mk.k4 + a.mk.ace), `${a.mk.k3} 3K · ${a.mk.k4} 4K · ${a.mk.ace} ace`)}
        ${t("Clutches", n0(a.clutches.reduce((s, c) => s + c.v, 0)), `de ${a.clutches.reduce((s, c) => s + c.t, 0)} situações`)}
        ${t("Trocas", n0(a.trocou), `foi trocado ${a.trocado}x`)}
        ${t("Plants / defuses", `${a.plants} / ${a.defuses}`)}
      </div>` : ""}
    </section>`;
}

function blocoForma(d) {
  const ps = (d.leve?.partidas || []).slice(0, 20).reverse();
  if (!ps.length) return "";
  const max = Math.max(300, ...ps.map((p) => p.acs));
  return `<section class="cartao"><div class="cartao__titulo"><h3>Forma recente</h3><small class="suave">ACS por partida, da mais antiga para a mais nova</small></div>
      <div class="trk-forma">${ps.map((p) => `<span class="trk-forma__b trk-${p.res}" style="--h:${Math.max(6, (100 * p.acs) / max).toFixed(1)}%" title="${esc(`${p.mapa} · ${p.ag} · ${p.nos}–${p.eles} · ${p.k}/${p.d}/${p.a} · ACS ${p.acs}`)}"><i></i></span>`).join("")}</div>
      <div class="trk-forma__leg"><span class="trk-v">Vitória</span><span class="trk-d">Derrota</span></div></section>`;
}

function blocoLados(d) {
  const L = d.completo?.avancado?.lados;
  if (!L) return "";
  const lin = (rot, x) => `<div class="trk-lado"><strong>${rot}</strong><div class="trk-lado__barra">${`<div class="barra"><span style="width:${x.vit}%"></span></div>`}</div>
      <span><b class="${cls(x.vit, 55, 45)}">${pc(x.vit)}</b> <small class="suave">${x.r} rounds</small></span><span>K/D <b>${n2(x.kd)}</b></span><span>KPR <b>${n2(x.kpr)}</b></span></div>`;
  const c = d.completo.avancado.clutches;
  return `<div class="grade-2 secao trk-g2">
    <section class="cartao"><div class="cartao__titulo"><h3>Ataque × defesa</h3></div>${lin("Ataque", L.atk)}${lin("Defesa", L.def)}</section>
    <section class="cartao"><div class="cartao__titulo"><h3>Clutches</h3><small class="suave">venceu / situações</small></div>
      <div class="trk-clutch">${c.map((x) => `<div><small>1v${x.n}</small><b>${x.v}<span class="suave">/${x.t}</span></b>${x.t ? `<span class="suave pequeno">${pc(Math.round((100 * x.v) / x.t))}</span>` : ""}</div>`).join("")}</div></section>
  </div>`;
}

function tabela(titulo, linhas, colunas, extra = "") {
  if (!linhas.length) return "";
  return `<section class="cartao"><div class="cartao__titulo"><h3>${titulo}</h3>${extra}</div>
    <div class="rolagem"><table class="tabela"><thead><tr>${colunas.map((c) => `<th>${c[0]}</th>`).join("")}</tr></thead>
    <tbody>${linhas.map((l) => `<tr>${colunas.map((c) => `<td>${c[1](l)}</td>`).join("")}</tr>`).join("")}</tbody></table></div></section>`;
}

function blocoAgentesMapas(d) {
  const ag = d.leve?.agentes || [], mp = d.leve?.mapas || [];
  const cols = (nomeF) => [
    [nomeF[0], nomeF[1]], ["Partidas", (x) => x.n], ["Vitórias", (x) => `<b class="${cls(x.vit, 55, 45)}">${pc(x.vit)}</b>`],
    ["K/D", (x) => n2(x.kd)], ["ACS", (x) => x.acs], ["ADR", (x) => x.adr], ["HS%", (x) => pc(x.hs)]];
  return `<div class="grade-2 secao trk-g2">
    ${tabela("Agentes", ag, cols(["Agente", (x) => `<span class="trk-celula">${imagem(imgAg(x.id), "", "trk-mini", x.nome)}${esc(x.nome)}</span>`]))}
    ${tabela("Mapas", mp, cols(["Mapa", (x) => `<span class="trk-celula">${imgMapa(x.id) ? `<img class="trk-faixa" src="${esc(imgMapa(x.id))}" alt="" loading="lazy">` : ""}${esc(x.nome)}</span>`]))}
  </div>`;
}

function blocoArmas(d) {
  const ar = d.completo?.armas || [];
  if (!ar.length) return "";
  const max = ar[0].k;
  return `<section class="cartao"><div class="cartao__titulo"><h3>Armas</h3><small class="suave">abates nas últimas ${d.completo.n} partidas</small></div>
    <div class="trk-armas">${ar.map((w) => `<div class="trk-arma"><span class="trk-arma__img">${imgArma(w.id) ? `<img src="${esc(imgArma(w.id))}" alt="" loading="lazy">` : ""}</span>
      <strong>${esc(w.nome)}</strong><div class="barra"><span style="width:${((100 * w.k) / max).toFixed(1)}%"></span></div><span><b>${w.k}</b> <small class="suave">${pc(w.pct)}</small></span></div>`).join("")}</div></section>`;
}

function blocoEncontros(d, aba) {
  const es = d.completo?.encontros || [];
  const junto = es.filter((e) => e.junto).sort((a, b) => b.junto - a.junto), contra = es.filter((e) => e.contra || e.matei + e.morri).sort((a, b) => (b.contra - a.contra) || ((b.matei + b.morri) - (a.matei + a.morri)));
  const lista = aba === "contra" ? contra : junto;
  const linha = (e) => {
    const n = aba === "contra" ? e.contra : e.junto, v = aba === "contra" ? e.contraV : e.juntoV;
    const duelo = e.matei + e.morri;
    return `<tr><td><span class="trk-celula">${imagem(imgCard(e.card), "", "trk-mini trk-mini--card", e.riot)}${linkRiot(e.riot)}</span></td>
      <td>${n}</td><td><b class="${cls(n ? (100 * v) / n : null, 55, 45)}">${n ? pc(Math.round((100 * v) / n)) : "—"}</b> <small class="suave">${v}V ${n - v}D</small></td>
      ${aba === "contra" ? `<td>${duelo ? `<span class="trk-duelo"><b class="bom">${e.matei}</b>–<b class="ruim">${e.morri}</b></span>` : "—"}</td>` : ""}
      <td>${e.ag ? esc(e.ag) : "—"}</td><td class="suave">${e.ultima ? esc(relativo(e.ultima)) : "—"}</td></tr>`;
  };
  return `<section class="cartao secao trk-encontros"><div class="cartao__titulo"><h3>Encontros</h3>
      <div class="chips" role="group" aria-label="Tipo de encontro">
        <button type="button" class="chip${aba !== "contra" ? " ativo" : ""}" data-trk-enc="junto">Joga junto <small>${junto.length}</small></button>
        <button type="button" class="chip${aba === "contra" ? " ativo" : ""}" data-trk-enc="contra">Enfrentou <small>${contra.length}</small></button></div></div>
    <p class="suave pequeno">Quem mais apareceu nas últimas ${d.completo.n} partidas completas. ${aba === "contra" ? "Duelos: quantas vezes matou × morreu para a pessoa." : "Vitórias jogando no mesmo time."}</p>
    ${lista.length ? `<div class="rolagem"><table class="tabela"><thead><tr><th>Jogador</th><th>Partidas</th><th>Vitórias</th>${aba === "contra" ? "<th>Duelos</th>" : ""}<th>Agente</th><th>Última vez</th></tr></thead>
      <tbody>${lista.map(linha).join("")}</tbody></table></div>` : `<p class="suave pequeno">Ninguém repetido nessas partidas.</p>`}
  </section>`;
}

function placar(p) {
  const tr = (j) => `<tr class="${j.eu ? "membro" : ""}"><td><span class="trk-celula">${imagem(imgAg(j.ag_id), "", "trk-mini", j.ag || "")}${j.eu ? `<strong>${nomeRiot(j.riot)}</strong>` : linkRiot(j.riot)}</span></td>
    <td>${j.tier ? imagem(imgRankId(j.tier), "", "trk-rank", "") : ""}</td><td>${j.acs}</td><td>${j.k}/${j.d}/${j.a}</td><td>${j.adr}</td></tr>`;
  const metade = (nosso) => `<table class="tabela trk-placar"><thead><tr><th>${nosso ? "Time" : "Adversários"}</th><th>Elo</th><th>ACS</th><th>K/D/A</th><th>ADR</th></tr></thead>
    <tbody>${p.jogadores.filter((j) => j.nosso === nosso).map(tr).join("")}</tbody></table>`;
  return `<div class="rolagem">${metade(true)}${metade(false)}</div>`;
}

function blocoPartidas(d) {
  const ps = d.leve?.partidas || [];
  if (!ps.length) return "";
  const det = new Map((d.completo?.placares || []).map((p) => [p.id, p]));
  return `<section class="cartao secao"><div class="cartao__titulo"><h3>Partidas</h3><small class="suave">toque para ver o placar (últimas ${det.size})</small></div>
    <div class="trk-partidas">${ps.map((p, i) => {
      const tem = det.has(p.id);
      const resumo = `<span class="trk-res trk-${p.res}">${p.res === "v" ? "V" : p.res === "d" ? "D" : "E"}</span>
        ${imagem(imgAg(p.ag_id), "", "trk-mini", p.ag)}
        <span class="trk-p__mapa"><strong>${esc(p.mapa)}</strong><small class="suave">${esc(dataHora(p.t))}</small></span>
        <span class="trk-p__placar"><b class="${p.res === "v" ? "bom" : p.res === "d" ? "ruim" : ""}">${p.nos}–${p.eles}</b></span>
        <span class="trk-p__kda"><b>${p.k}/${p.d}/${p.a}</b><small class="suave">K/D/A</small></span>
        <span class="trk-p__n"><b>${p.acs}</b><small class="suave">ACS</small></span>
        <span class="trk-p__n trk-p__hs"><b>${pc(p.hs)}</b><small class="suave">HS</small></span>
        ${p.tier ? imagem(imgRankId(p.tier), "", "trk-rank", "") : "<span></span>"}`;
      const escondida = i >= 15 ? " hidden data-trk-mais-item" : "";
      return tem ? `<details class="trk-p"${escondida}><summary>${resumo}</summary>${placar(det.get(p.id))}</details>` : `<div class="trk-p trk-p--sem"${escondida}>${resumo}</div>`;
    }).join("")}</div>
    ${ps.length > 15 ? `<p class="trk-mais"><button type="button" class="botao-secundario botao-mini" data-trk-mais>Ver mais ${ps.length - 15} partidas</button></p>` : ""}</section>`;
}

function blocoTemporadas(d) {
  const ts = d.elo?.temporadas || [];
  if (!ts.length) return "";
  return `<section class="cartao"><div class="cartao__titulo"><h3>Temporadas</h3></div>
    <div class="trk-temps">${ts.map((t) => `<div class="trk-temp">${t.tier ? imagem(imgRankId(t.tier), "", "trk-rank", "") : ""}<div><strong>${esc(String(t.temporada || "").toUpperCase())}</strong>
      <small class="suave">${esc(nomeTier(t.nome))} · ${t.v}V ${t.n - t.v}D</small></div></div>`).join("")}</div></section>`;
}

export function htmlTracker(d, fila, aba = "junto") {
  if (!d.leve?.partidas?.length && !d.completo?.n) {
    return `${barraTopo(d.conta.riot, fila, d)}${blocoElo(d)}<div class="vazio secao"><strong>Nenhuma partida nesta fila</strong><p>Troque a fila acima ou sincronize depois de jogar.</p></div>`;
  }
  return `${barraTopo(d.conta.riot, fila, d)}
    ${(d.avisos || []).map((a) => `<p class="aviso secao">${icone("info")}<span>${esc(a)}</span></p>`).join("")}
    ${blocoElo(d)}
    <div class="secao">${blocoGeral(d)}</div>
    <div class="secao">${blocoForma(d)}</div>
    ${blocoLados(d)}
    ${blocoAgentesMapas(d)}
    <div class="grade-2 secao trk-g2">${blocoArmas(d)}${blocoTemporadas(d)}</div>
    <div data-trk-encontros>${blocoEncontros(d, aba)}</div>
    ${blocoPartidas(d)}`;
}

const esqueleto = `<div class="trk-carregando secao" aria-busy="true"><p class="suave pequeno">Buscando as partidas na Riot…</p>
  <div class="esq-grade">${'<div class="esq-cartao" style="min-height:92px"><span class="esq esq--texto" style="width:45%"></span><span class="esq esq--numero"></span><span class="esq esq--texto" style="width:70%"></span></div>'.repeat(6)}</div></div>`;

/**
 * Liga a área de estatísticas: el é o contêiner; comCabecalho mostra a capa (para quem não tem conta no site).
 */
export async function ligarTracker(el, riot, { comCabecalho = false } = {}) {
  let fila = ler("tracker.fila", "competitive"), aba = "junto", dados = null;
  const desenhar = async (sync = false) => {
    el.innerHTML = (dados && comCabecalho ? cabecalho(dados) : "") + esqueleto;
    let d;
    try { d = await buscarTracker(riot, fila, sync); } catch (e) { d = { ok: false, motivo: "Sem conexão agora." }; }
    if (!d.ok) {
      el.innerHTML = `<div class="vazio secao"><strong>${d.privado ? "Estatísticas privadas" : "Não deu para carregar as estatísticas"}</strong><p>${esc(d.motivo || "Tente de novo.")}</p>
        ${d.privado ? "" : `<p><button type="button" class="botao-secundario" data-trk-sync>${icone("atualizar")} Tentar de novo</button></p>`}</div>`;
      return;
    }
    dados = d;
    el.innerHTML = (comCabecalho ? cabecalho(d) : "") + htmlTracker(d, fila, aba);
    if (comCabecalho) document.title = `${d.conta.riot} · ValReport`;
  };
  el.addEventListener("click", (ev) => {
    const f = ev.target.closest("[data-trk-fila]");
    if (f) { fila = f.dataset.trkFila; guardar("tracker.fila", fila); desenhar(); return; }
    if (ev.target.closest("[data-trk-sync]")) { desenhar(true); return; }
    const mais = ev.target.closest("[data-trk-mais]");
    if (mais) { el.querySelectorAll("[data-trk-mais-item]").forEach((x) => { x.hidden = false; }); mais.parentElement.remove(); return; }
    const e = ev.target.closest("[data-trk-enc]");
    if (e && dados) { aba = e.dataset.trkEnc; el.querySelector("[data-trk-encontros]").innerHTML = blocoEncontros(dados, aba); }
  });
  await desenhar();
}
