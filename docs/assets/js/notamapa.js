// Nota ValReport no mapa (v52)
// Uma nota própria de 0 a 500, com letras de C a S, inspirada na ideia do Map Rating do jogo,
// mas calculada só com as partidas que o ValReport já coleta. Não é a nota do jogo (essa é
// privada e não sai em nenhuma API) e não lê nada do cliente.
//
// Entram as partidas Competitivas e de Premier no mapa, as mais novas pesando mais:
//   30% vitórias · 15% rounds vencidos no ataque · 15% na defesa · 40% Índice ValReport da partida
// Cada parte é puxada para a média quando há poucos dados, para uma partida só não decidir a nota.
import { esc, num, pct } from "./util.js";
import { itensDe, FILTROS_PADRAO } from "./dados.js";

export const FILAS_NOTA = ["competitive", "premier"];
export const PARTIDAS_MINIMAS = 3;        // antes disso o mapa fica "calibrando"
const PESO_RECENTE = 0.8;                 // cada partida mais antiga vale 80% da seguinte
const PRIOR = { win: 1.5, rounds: 6, ind: 1.5 };

const LETRAS = [   // [a partir de, letra]
  [380, "S"], [350, "A++"], [325, "A+"], [300, "A"], [259, "B++"], [217, "B+"], [175, "B"],
  [125, "C++"], [75, "C+"], [0, "C"],
];
export const letraDe = (nota) => (LETRAS.find(([min]) => nota >= min) || LETRAS.at(-1))[1];
const classeLetra = (letra) => ({ S: "ouro", A: "vitoria", B: "destaque", C: "alerta" })[letra[0]] || "";

const limitar = (x, a, b) => Math.max(a, Math.min(b, x));
const encolher = (soma, peso, prior, centro) => (soma + prior * centro) / (peso + prior);

/** Calcula a nota de uma lista de itens {p, m} do MESMO mapa, do mais novo para o mais antigo */
export function calcularNota(itens) {
  const lst = itens.filter((it) => FILAS_NOTA.includes(it.p.fila)).sort((a, b) => (b.p.t > a.p.t ? 1 : b.p.t < a.p.t ? -1 : 0));
  const n = lst.length;
  if (!n) return null;
  let pw = 0, sw = 0, ra = 0, rva = 0, rd = 0, rvd = 0, pi = 0, si = 0;
  lst.forEach(({ m }, k) => {
    const w = PESO_RECENTE ** k;
    pw += w; sw += w * (m.res === "V" ? 1 : m.res === "E" ? 0.5 : 0);
    ra += w * (m.lados?.a?.[0] || 0); rva += w * (m.lados?.a?.[1] || 0);
    rd += w * (m.lados?.d?.[0] || 0); rvd += w * (m.lados?.d?.[1] || 0);
    if (m.ind != null) { pi += w; si += w * m.ind; }
  });
  const partes = {
    vitorias: encolher(sw, pw, PRIOR.win, 0.5),
    ataque: encolher(rva, ra, PRIOR.rounds, 0.5),
    defesa: encolher(rvd, rd, PRIOR.rounds, 0.5),
    indice: encolher(si, pi, PRIOR.ind, 50),
  };
  const s = 0.30 * (partes.vitorias - 0.5) / 0.25 + 0.15 * (partes.ataque - 0.5) / 0.15
          + 0.15 * (partes.defesa - 0.5) / 0.15 + 0.40 * (partes.indice - 50) / 20;
  const nota = Math.round(limitar(250 + 100 * s, 0, 500));
  return { nota, letra: letraDe(nota), n, calibrando: n < PARTIDAS_MINIMAS, partes };
}

/** Notas de um jogador em todos os mapas: Map(mapa → nota). Ignora os filtros da tela de propósito. */
export function notasDoJogador(slug) {
  const porMapa = new Map();
  for (const it of itensDe(slug, FILTROS_PADRAO)) {
    if (!FILAS_NOTA.includes(it.p.fila)) continue;
    if (!porMapa.has(it.p.mapa)) porMapa.set(it.p.mapa, []);
    porMapa.get(it.p.mapa).push(it);
  }
  const out = new Map();
  for (const [mapa, lst] of porMapa) { const r = calcularNota(lst); if (r) out.set(mapa, r); }
  return out;
}

/** Média da equipe num mapa (só quem já saiu da calibração) */
export function mediaEquipe(notas) {
  const ok = notas.filter((r) => r && !r.calibrando);
  if (!ok.length) return null;
  const nota = Math.round(ok.reduce((a, r) => a + r.nota, 0) / ok.length);
  return { nota, letra: letraDe(nota), jogadores: ok.length };
}

const dica = (r) => r.calibrando ? `Calibrando: ${r.n} de ${PARTIDAS_MINIMAS} partidas Competitivas ou de Premier neste mapa`
  : `${r.nota}/500 · ${r.n} partida${r.n === 1 ? "" : "s"} · vitórias ${pct(r.partes.vitorias)} · ataque ${pct(r.partes.ataque)} · defesa ${pct(r.partes.defesa)} · Índice ${num(r.partes.indice)}`;

/** Selo com a letra (ou "calibrando") */
export function seloNota(r, { grande = false } = {}) {
  if (!r) return `<span class="selo nota-mapa" title="Sem partidas Competitivas ou de Premier neste mapa">—</span>`;
  if (r.calibrando) return `<span class="selo nota-mapa nota-mapa--calibrando" title="${esc(dica(r))}">${r.n}/${PARTIDAS_MINIMAS}</span>`;
  return `<span class="selo nota-mapa ${grande ? "nota-mapa--grande" : ""} selo--${classeLetra(r.letra)}" title="${esc(dica(r))}">${esc(r.letra)}</span>`;
}

/** Selo da média da equipe */
export const seloMedia = (m) => `<span class="selo nota-mapa nota-mapa--grande selo--${classeLetra(m.letra)}" title="Média de ${m.jogadores} jogador${m.jogadores === 1 ? "" : "es"}: ${m.nota}/500">${esc(m.letra)}</span>`;

/** Linha para o cartão do mapa no perfil do jogador */
export function linhaNota(r) {
  if (!r) return `<div class="nota-mapa-linha"><span>Nota no mapa</span><span class="suave pequeno">só conta Competitivo e Premier</span></div>`;
  if (r.calibrando) return `<div class="nota-mapa-linha"><span>Nota no mapa</span>${seloNota(r)}<span class="suave pequeno">calibrando (${r.n} de ${PARTIDAS_MINIMAS})</span></div>`;
  return `<div class="nota-mapa-linha" title="${esc(dica(r))}"><span>Nota no mapa</span>${seloNota(r)}<strong>${r.nota}</strong><span class="suave pequeno">/500</span></div>`;
}

export const EXPLICACAO = `A <strong>Nota ValReport no mapa</strong> vai de 0 a 500 (letras de C a S) e usa só as partidas Competitivas e de Premier,
  com as mais recentes pesando mais: 30% vitórias, 15% rounds vencidos no ataque, 15% na defesa e 40% o Índice ValReport.
  Com menos de ${PARTIDAS_MINIMAS} partidas no mapa, ela fica calibrando. É uma nota nossa: não é o Map Rating do jogo, que é privado.`;
