// GET /api/jogador?riot=Nome%23TAG[&fila=competitive|premier|unrated|todas][&sync=1] — perfil estilo tracker (v56)
// de qualquer Riot ID, com ou sem equipe no ValReport. Busca na HenrikDev na hora e devolve tudo já calculado:
//   - conta (card, nível), elo atual, pico e histórico por temporada;
//   - visão geral das últimas partidas (histórico leve da API: até 40) com agentes, mapas e forma recente;
//   - estatísticas avançadas das últimas 20 partidas completas: rating (estilo HLTV 1.0), KAST, primeiro abate e
//     primeira morte, multi-kills, clutches, trocas, ataque × defesa, armas, encontros (com quem joga junto e contra
//     quem mais enfrenta, com o placar de duelos) e o placar de cada partida (todo mundo clicável).
// Quem pede manda o login do site (Authorization: Bearer <token do Supabase>). O banco (riot_stats_pedir) confere o
// login, a privacidade da pessoa consultada e o ritmo (60 consultas por hora). A chave da HenrikDev fica só aqui, na
// variável HENRIKDEV_API_KEY do Vercel. Cada instância guarda o resultado por 10 minutos (sync=1 busca de novo).

const SUPABASE_URL = process.env.VALREPORT_SUPABASE_URL || "https://qmstulzsoizdrhqwcrbu.supabase.co";
const SUPABASE_CHAVE = process.env.VALREPORT_SUPABASE_CHAVE || "sb_publishable_fOqA_YiWnDKoBhHMv4z7bw_qjl23we-";   // pública (a mesma do site)
const HENRIK = (process.env.HENRIKDEV_URL || "https://api.henrikdev.xyz").replace(/\/+$/, "");
const FILAS = { competitive: "competitive", premier: "premier", unrated: "unrated", swiftplay: "swiftplay", todas: "" };
const CACHE_MS = 10 * 60 * 1000;
const cache = new Map();

function responder(res, status, corpo, extra = {}) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "private, no-store");
  for (const [k, v] of Object.entries(extra)) res.setHeader(k, v);
  res.end(JSON.stringify(corpo));
}

async function henrik(caminho, chave) {
  const r = await fetch(`${HENRIK}${caminho}`, { headers: { Authorization: chave, Accept: "application/json" } });
  const j = await r.json().catch(() => null);
  if (r.status === 404) return { erro: "nao_encontrado" };
  if (r.status === 429) return { erro: "limite" };
  if (r.status === 401 || r.status === 403) return { erro: "chave" };
  if (!r.ok) return { erro: "api", status: r.status };
  return { dados: j?.data ?? null };
}

// ---------- Cálculos (puros, testáveis) ----------
const r1 = (v) => Math.round(v * 10) / 10;
const r2 = (v) => Math.round(v * 100) / 100;
const div = (a, b) => (b ? a / b : 0);
const g = (o, ...ch) => { for (const c of ch) { if (o == null) return undefined; o = o[c]; } return o; };

function linhaBase() { return { n: 0, v: 0, k: 0, d: 0, a: 0, score: 0, dano: 0, rounds: 0, hs: 0, tiros: 0 }; }
function somar(x, p) {
  x.n++; x.v += p.venceu ? 1 : 0; x.k += p.k; x.d += p.d; x.a += p.a; x.score += p.score; x.dano += p.dano;
  x.rounds += p.rounds; x.hs += p.hs; x.tiros += p.tiros;
}
function fechar(x) {
  return { n: x.n, v: x.v, vit: r1(100 * div(x.v, x.n)), kd: r2(div(x.k, x.d || 1)), kda: r2(div(x.k + x.a, x.d || 1)),
    acs: Math.round(div(x.score, x.rounds)), adr: Math.round(div(x.dano, x.rounds)), hs: r1(100 * div(x.hs, x.tiros)),
    kpr: r2(div(x.k, x.rounds)), k: x.k, d: x.d, a: x.a };
}

/** Histórico leve (stored-matches v1) → visão geral, agentes, mapas e forma */
function resumirLeves(lista, fila) {
  const ps = [];
  for (const m of lista || []) {
    const st = m?.stats || {}, meta = m?.meta || {};
    const time = String(st.team || "").toLowerCase();
    const nos = g(m, "teams", time) ?? 0, eles = time === "red" ? g(m, "teams", "blue") ?? 0 : g(m, "teams", "red") ?? 0;
    const rounds = nos + eles;
    if (!rounds) continue;
    if (fila && meta.mode && String(meta.mode).toLowerCase() !== fila) continue;
    const sh = st.shots || {};
    ps.push({ id: meta.id, t: meta.started_at, mapa: g(meta, "map", "name") || "?", mapa_id: g(meta, "map", "id") || null,
      ag: g(st, "character", "name") || "?", ag_id: g(st, "character", "id") || null, tier: st.tier || 0,
      k: st.kills || 0, d: st.deaths || 0, a: st.assists || 0, score: st.score || 0, dano: g(st, "damage", "made") || 0,
      hs: sh.head || 0, tiros: (sh.head || 0) + (sh.body || 0) + (sh.leg || 0), rounds, nos, eles,
      venceu: nos > eles, empate: nos === eles, temporada: g(meta, "season", "short") || null });
  }
  ps.sort((a, b) => (a.t < b.t ? 1 : -1));
  const geral = linhaBase(), agentes = new Map(), mapas = new Map();
  for (const p of ps) {
    somar(geral, p);
    if (!agentes.has(p.ag)) agentes.set(p.ag, { ...linhaBase(), id: p.ag_id });
    somar(agentes.get(p.ag), p);
    if (!mapas.has(p.mapa)) mapas.set(p.mapa, { ...linhaBase(), id: p.mapa_id });
    somar(mapas.get(p.mapa), p);
  }
  const ordenar = (m) => [...m.entries()].map(([nome, x]) => ({ nome, id: x.id, ...fechar(x) })).sort((a, b) => b.n - a.n || b.vit - a.vit);
  return {
    geral: fechar(geral), agentes: ordenar(agentes), mapas: ordenar(mapas),
    partidas: ps.map((p) => ({ id: p.id, t: p.t, mapa: p.mapa, mapa_id: p.mapa_id, ag: p.ag, ag_id: p.ag_id, tier: p.tier, k: p.k, d: p.d, a: p.a,
      acs: Math.round(div(p.score, p.rounds)), adr: Math.round(div(p.dano, p.rounds)), hs: r1(100 * div(p.hs, p.tiros)), nos: p.nos, eles: p.eles,
      res: p.venceu ? "v" : p.empate ? "e" : "d" })),
  };
}

/** Lado de ataque de cada round: quem planta é o ataque; sem plant, a regra das metades (e prorrogação alternada) */
function atacantes(rounds) {
  const base = (i) => (i < 12 ? "Red" : i < 24 ? "Blue" : (i % 2 === 0 ? "Red" : "Blue"));
  // descobre se o Red começou atacando pelos plants da 1ª metade
  let redAtk = 0, blueAtk = 0;
  rounds.forEach((r, i) => {
    const t = g(r, "plant", "player", "team");
    if (!t || i >= 24) return;
    const atkNaRegra = base(i);
    if (t === atkNaRegra) redAtk++; else blueAtk++;
  });
  const inverter = blueAtk > redAtk;
  return rounds.map((r, i) => { const b = base(i); return inverter ? (b === "Red" ? "Blue" : "Red") : b; });
}

/** Partidas completas (v4) → estatísticas avançadas, armas, encontros e placares */
function resumirCompletas(lista, puuid) {
  const tot = { n: 0, v: 0, rounds: 0, k: 0, d: 0, a: 0, score: 0, dano: 0, hs: 0, tiros: 0, kast: 0, fk: 0, fd: 0,
    mk: [0, 0, 0, 0, 0, 0], clutch: {}, clutchTent: {}, trocou: 0, trocado: 0, plants: 0, defuses: 0,
    lado: { atk: { r: 0, v: 0, k: 0, d: 0 }, def: { r: 0, v: 0, k: 0, d: 0 } }, primeiroDuelo: [0, 0] };
  const armas = new Map(), pessoas = new Map(), placares = [];
  const pessoa = (pl) => {
    const chave = pl.puuid;
    if (!pessoas.has(chave)) pessoas.set(chave, { riot: `${pl.name}#${pl.tag}`, card: g(pl, "customization", "card") || null,
      junto: 0, juntoV: 0, contra: 0, contraV: 0, matei: 0, morri: 0, ags: new Map(), ultima: null });
    return pessoas.get(chave);
  };
  for (const m of lista || []) {
    const pls = m?.players || [];
    const eu = pls.find((p) => p.puuid === puuid);
    const rounds = (m?.rounds || []).filter((r) => r && r.result !== "Surrendered");
    if (!eu || !rounds.length || pls.length !== 10) continue;
    const meuTime = eu.team_id;
    const times = Object.fromEntries((m.teams || []).map((t) => [t.team_id, t]));
    const nos = g(times, meuTime, "rounds", "won") ?? 0;
    const eles = Object.values(times).find((t) => t.team_id !== meuTime)?.rounds?.won ?? 0;
    const venceu = nos > eles;
    tot.n++; tot.v += venceu ? 1 : 0; tot.rounds += rounds.length;
    const st = eu.stats || {};
    tot.k += st.kills || 0; tot.d += st.deaths || 0; tot.a += st.assists || 0; tot.score += st.score || 0;
    tot.dano += g(st, "damage", "dealt") || 0; tot.hs += st.headshots || 0;
    tot.tiros += (st.headshots || 0) + (st.bodyshots || 0) + (st.legshots || 0);
    const t0 = m.metadata?.started_at || null;
    // encontros
    for (const p of pls) {
      if (p.puuid === puuid) continue;
      const x = pessoa(p);
      if (p.team_id === meuTime) { x.junto++; x.juntoV += venceu ? 1 : 0; } else { x.contra++; x.contraV += venceu ? 1 : 0; }
      const ag = g(p, "agent", "name"); if (ag) x.ags.set(ag, (x.ags.get(ag) || 0) + 1);
      if (!x.ultima || (t0 && t0 > x.ultima)) x.ultima = t0;
    }
    const kills = (m.kills || []).slice().sort((a, b) => (a.round - b.round) || ((a.time_in_round_in_ms || 0) - (b.time_in_round_in_ms || 0)));
    const porRound = new Map();
    for (const k of kills) { if (!porRound.has(k.round)) porRound.set(k.round, []); porRound.get(k.round).push(k); }
    const atk = atacantes(rounds);
    const timeDe = Object.fromEntries(pls.map((p) => [p.puuid, p.team_id]));
    rounds.forEach((r, i) => {
      const ks = porRound.get(i) || [];
      const ladoEu = atk[i] === meuTime ? "atk" : "def";
      const ganhou = r.winning_team === meuTime;
      const L = tot.lado[ladoEu]; L.r++; L.v += ganhou ? 1 : 0;
      let k = 0, morreu = false, assist = false, trocadoR = false;
      const vivos = { [meuTime]: new Set(pls.filter((p) => p.team_id === meuTime).map((p) => p.puuid)) };
      const outro = pls.find((p) => p.team_id !== meuTime)?.team_id;
      vivos[outro] = new Set(pls.filter((p) => p.team_id === outro).map((p) => p.puuid));
      let clutchN = 0;
      ks.forEach((ev, j) => {
        const kp = g(ev, "killer", "puuid"), vp = g(ev, "victim", "puuid");
        if (j === 0) {
          if (kp === puuid) { tot.fk++; tot.primeiroDuelo[0]++; }
          if (vp === puuid) { tot.fd++; tot.primeiroDuelo[1]++; }
        }
        if (kp === puuid && vp && timeDe[vp] !== meuTime) {
          k++; L.k++;
          const arma = g(ev, "weapon", "name") || "Habilidade";
          const w = armas.get(arma) || { k: 0, id: g(ev, "weapon", "id") || null, tipo: g(ev, "weapon", "type") || null };
          w.k++; armas.set(arma, w);
          const x = pessoas.get(vp); if (x) x.matei++;
          // troca: eu matei quem matou um aliado nos últimos 5 s
          if (ks.slice(0, j).some((e) => g(e, "killer", "puuid") === vp && timeDe[g(e, "victim", "puuid")] === meuTime
            && (ev.time_in_round_in_ms || 0) - (e.time_in_round_in_ms || 0) <= 5000)) tot.trocou++;
        }
        if (vp === puuid) {
          morreu = true; L.d++;
          const x = pessoas.get(kp); if (x && timeDe[kp] !== meuTime) x.morri++;
          // fui trocado: um aliado matou quem me matou em até 5 s
          if (ks.slice(j + 1).some((e) => g(e, "victim", "puuid") === kp && timeDe[g(e, "killer", "puuid")] === meuTime
            && (e.time_in_round_in_ms || 0) - (ev.time_in_round_in_ms || 0) <= 5000)) { trocadoR = true; tot.trocado++; }
        }
        if ((ev.assistants || []).some((a) => a.puuid === puuid)) assist = true;
        if (vp && vivos[timeDe[vp]]) vivos[timeDe[vp]].delete(vp);
        // clutch: fiquei sozinho vivo contra N
        if (!clutchN && vivos[meuTime].size === 1 && vivos[meuTime].has(puuid) && vivos[outro].size > 0) clutchN = vivos[outro].size;
      });
      if (clutchN) {
        tot.clutchTent[clutchN] = (tot.clutchTent[clutchN] || 0) + 1;
        if (ganhou) tot.clutch[clutchN] = (tot.clutch[clutchN] || 0) + 1;
      }
      tot.mk[Math.min(5, k)]++;
      if (k || assist || !morreu || trocadoR) tot.kast++;
      if (g(r, "plant", "player", "puuid") === puuid) tot.plants++;
      if (g(r, "defuse", "player", "puuid") === puuid) tot.defuses++;
    });
    if (placares.length < 20) {
      placares.push({ id: m.metadata?.match_id, t: t0, mapa: g(m, "metadata", "map", "name"), nos, eles, res: venceu ? "v" : nos === eles ? "e" : "d",
        jogadores: pls.map((p) => ({ riot: `${p.name}#${p.tag}`, eu: p.puuid === puuid, nosso: p.team_id === meuTime,
          ag: g(p, "agent", "name"), ag_id: g(p, "agent", "id"), tier: g(p, "tier", "id") || 0,
          k: g(p, "stats", "kills") || 0, d: g(p, "stats", "deaths") || 0, a: g(p, "stats", "assists") || 0,
          acs: Math.round(div(g(p, "stats", "score") || 0, rounds.length)), adr: Math.round(div(g(p, "stats", "damage", "dealt") || 0, rounds.length)) }))
          .sort((a, b) => (b.nosso - a.nosso) || (b.acs - a.acs)) });
    }
  }
  const R = tot.rounds || 1;
  const mkScore = tot.mk[1] + 4 * tot.mk[2] + 9 * tot.mk[3] + 16 * tot.mk[4] + 25 * tot.mk[5];
  const rating = tot.rounds ? r2(((tot.k / R) / 0.679 + 0.7 * ((R - tot.d) / R) / 0.317 + (mkScore / R) / 1.277) / 2.7) : null;
  const totalArmas = [...armas.values()].reduce((s, w) => s + w.k, 0);
  const encontros = [...pessoas.values()].filter((x) => x.junto + x.contra >= 2 || x.matei + x.morri >= 4)
    .map((x) => ({ riot: x.riot, card: x.card, junto: x.junto, juntoV: x.juntoV, contra: x.contra, contraV: x.contraV, matei: x.matei, morri: x.morri,
      ag: [...x.ags.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || null, ultima: x.ultima }))
    .sort((a, b) => (b.junto + b.contra) - (a.junto + a.contra) || (b.matei + b.morri) - (a.matei + a.morri)).slice(0, 30);
  const lado = (L) => ({ r: L.r, vit: r1(100 * div(L.v, L.r)), kpr: r2(div(L.k, L.r)), kd: r2(div(L.k, L.d || 1)) });
  return {
    n: tot.n, rounds: tot.rounds,
    avancado: tot.rounds ? { rating, kast: r1(100 * tot.kast / R), kpr: r2(tot.k / R), dpr: r2(tot.d / R), apr: r2(tot.a / R),
      adr: Math.round(tot.dano / R), acs: Math.round(tot.score / R), hs: r1(100 * div(tot.hs, tot.tiros)), kd: r2(div(tot.k, tot.d || 1)),
      fk: tot.fk, fd: tot.fd, fkpr: r2(tot.fk / R), fdpr: r2(tot.fd / R), primeiroDuelo: r1(100 * div(tot.fk, tot.fk + tot.fd)),
      mk: { k2: tot.mk[2], k3: tot.mk[3], k4: tot.mk[4], ace: tot.mk[5] },
      clutches: [1, 2, 3, 4, 5].map((n) => ({ n, v: tot.clutch[n] || 0, t: tot.clutchTent[n] || 0 })),
      trocou: tot.trocou, trocado: tot.trocado, plants: tot.plants, defuses: tot.defuses,
      lados: { atk: lado(tot.lado.atk), def: lado(tot.lado.def) } } : null,
    armas: [...armas.entries()].map(([nome, w]) => ({ nome, id: w.id, tipo: w.tipo, k: w.k, pct: r1(100 * div(w.k, totalArmas)) }))
      .sort((a, b) => b.k - a.k).slice(0, 12),
    encontros, placares,
  };
}

function resumirElo(mmr) {
  if (!mmr) return null;
  const cur = mmr.current || {}, peak = mmr.peak || {};
  return {
    atual: { tier: g(cur, "tier", "id") || 0, nome: g(cur, "tier", "name") || null, rr: cur.rr ?? null, mudanca: cur.last_change ?? null,
      faltam: cur.games_needed_for_rating ?? 0, placar: g(cur, "leaderboard_placement", "rank") ?? null },
    pico: { tier: g(peak, "tier", "id") || 0, nome: g(peak, "tier", "name") || null, temporada: g(peak, "season", "short") || null },
    temporadas: (mmr.seasonal || []).map((s) => ({ temporada: g(s, "season", "short"), v: s.wins || 0, n: s.games || 0,
      tier: g(s, "end_tier", "id") || 0, nome: g(s, "end_tier", "name") || null })).filter((s) => s.n).reverse().slice(0, 12),
  };
}

function resumir({ conta, mmr, leves, completas, fila }) {
  const puuid = conta.puuid;
  return {
    v: 1, gerado_em: new Date().toISOString(), fila: fila || "todas",
    conta: { riot: `${conta.name}#${conta.tag}`, puuid, regiao: conta.region, nivel: conta.account_level ?? null,
      card: typeof conta.card === "string" ? conta.card : g(conta, "card", "id") || null, titulo: conta.title || null },
    elo: resumirElo(mmr),
    leve: resumirLeves(leves, fila),
    completo: resumirCompletas(completas, puuid),
  };
}

// ---------- Handler ----------
async function handler(req, res) {
  if (req.method !== "GET") return responder(res, 405, { ok: false, motivo: "Use GET." });
  const q = req.query || {};
  const riot = String(q.riot || "").trim();
  const m = riot.match(/^([^#]{1,16})#([^#]{1,5})$/);
  if (!m) return responder(res, 400, { ok: false, motivo: "Riot ID inválido. Use Nome#TAG." });
  const fila = Object.prototype.hasOwnProperty.call(FILAS, String(q.fila || "competitive")) ? String(q.fila || "competitive") : "competitive";
  const jwt = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "").trim();
  if (!jwt || jwt.length > 4096) return responder(res, 401, { ok: false, motivo: "Entre no site de novo." });
  const chave = process.env.HENRIKDEV_API_KEY;
  if (!chave) return responder(res, 503, { ok: false, codigo: "sem_chave", motivo: "Falta a chave da HenrikDev no Vercel (variável HENRIKDEV_API_KEY)." });

  // 1. O banco libera? (login, privacidade e ritmo)
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/riot_stats_pedir`, {
      method: "POST", headers: { apikey: SUPABASE_CHAVE, Authorization: `Bearer ${jwt}`, "Content-Type": "application/json" },
      body: JSON.stringify({ p_riot_id: riot }),
    });
    const d = await r.json().catch(() => null);
    if (r.status === 404) return responder(res, 503, { ok: false, codigo: "sem_sql", motivo: "Falta aplicar o supabase/atualizar.sql no banco." });
    if (r.status === 401 || r.status === 403 || (d && d.code === "42501")) return responder(res, 401, { ok: false, motivo: "Entre no site de novo." });
    if (!r.ok) return responder(res, 502, { ok: false, motivo: "O banco não respondeu direito; tente de novo em instantes." });
    if (!d?.ok) return responder(res, d?.privado ? 403 : 429, { ok: false, privado: Boolean(d?.privado), motivo: d?.motivo || "Não liberado." });
  } catch {
    return responder(res, 502, { ok: false, motivo: "Não deu para falar com o banco agora." });
  }

  const ch = `${riot.toLowerCase()}|${fila}`;
  const guardado = cache.get(ch);
  if (guardado && !q.sync && Date.now() - guardado.em < CACHE_MS) return responder(res, 200, { ok: true, ...guardado.dados, do_cache: true });

  // 2. HenrikDev
  try {
    const [nome, tag] = [encodeURIComponent(m[1]), encodeURIComponent(m[2])];
    const ac = await henrik(`/valorant/v2/account/${nome}/${tag}`, chave);
    if (ac.erro === "nao_encontrado") return responder(res, 404, { ok: false, motivo: "Riot ID não encontrado. Confira o nome e a tag." });
    if (ac.erro === "chave") return responder(res, 503, { ok: false, motivo: "A chave da HenrikDev foi recusada (HENRIKDEV_API_KEY)." });
    if (ac.erro === "limite") return responder(res, 429, { ok: false, motivo: "A API da HenrikDev está no limite agora. Tente de novo em 1 minuto." });
    if (ac.erro || !ac.dados?.puuid) return responder(res, 502, { ok: false, motivo: "A HenrikDev não respondeu direito agora." });
    const conta = ac.dados, reg = encodeURIComponent(conta.region || "br");
    const modo = FILAS[fila] ? `mode=${FILAS[fila]}&` : "";
    const [mmr, leves, p1, p2] = await Promise.all([
      henrik(`/valorant/v3/by-puuid/mmr/${reg}/pc/${conta.puuid}`, chave),
      henrik(`/valorant/v1/by-puuid/stored-matches/${reg}/${conta.puuid}?${modo}size=40`, chave),
      henrik(`/valorant/v4/by-puuid/matches/${reg}/pc/${conta.puuid}?${modo}size=10`, chave),
      henrik(`/valorant/v4/by-puuid/matches/${reg}/pc/${conta.puuid}?${modo}size=10&start=10`, chave),
    ]);
    if ([p1, leves].every((x) => x.erro === "limite")) return responder(res, 429, { ok: false, motivo: "A API da HenrikDev está no limite agora. Tente de novo em 1 minuto." });
    const vistos = new Set();
    const completas = [...(p1.dados || []), ...(p2.dados || [])].filter((x) => {
      const id = x?.metadata?.match_id; if (!id || vistos.has(id)) return false; vistos.add(id); return true;
    });
    const dados = resumir({ conta, mmr: mmr.dados, leves: leves.dados, completas, fila: FILAS[fila] });
    dados.avisos = [mmr, leves, p1, p2].some((x) => x.erro) ? ["Parte dos dados não veio da HenrikDev agora; sincronize de novo em 1 minuto."] : [];
    cache.set(ch, { em: Date.now(), dados });
    if (cache.size > 200) cache.delete(cache.keys().next().value);
    return responder(res, 200, { ok: true, ...dados });
  } catch {
    return responder(res, 502, { ok: false, motivo: "Não deu para falar com a HenrikDev agora." });
  }
}

module.exports = handler;
module.exports.resumir = resumir;
