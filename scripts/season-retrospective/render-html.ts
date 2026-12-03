// HTML da retrospectiva da temporada (#179), que o Chromium do Playwright imprime
// em PDF. Só apresentação: todo número vem pronto de buildSeasonRetrospective.

import { formatCurrency, formatPoints } from "../../src/lib/format";
import type {
  Highlight,
  SeasonRetrospective,
  StageRecord,
  TrajectoryLine,
} from "../../src/lib/season-retrospective";

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const pct = (v: number) => `${new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 }).format(v * 100)}%`;
const num = (v: number, digits = 1) => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: digits }).format(v);
const date = (d: Date) => new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", timeZone: "America/Sao_Paulo" }).format(d);
const minutes = (m: number) => `${Math.floor(m / 60)}h${String(Math.round(m % 60)).padStart(2, "0")}`;
const signed = (cents: number) => (cents > 0 ? `+${formatCurrency(cents)}` : formatCurrency(cents));
const names = (list: string[]) => list.map(esc).join(", ");

function card(title: string, body: string, detail = ""): string {
  return `<div class="card"><div class="card-title">${esc(title)}</div><div class="card-body">${body}</div>${
    detail ? `<div class="card-detail">${detail}</div>` : ""
  }</div>`;
}

function highlightCard(title: string, h: Highlight | null, format: (v: number) => string, detail = ""): string {
  if (!h) return card(title, `<span class="muted">—</span>`, detail);
  return card(title, names(h.names), `${format(h.value)}${detail ? ` · ${detail}` : ""}`);
}

function stageRecordCard(title: string, r: StageRecord | null, format: (v: number) => string): string {
  if (!r) return card(title, `<span class="muted">—</span>`);
  return card(
    title,
    r.entries.map((e) => esc(e.name)).join(", "),
    `${format(r.value)} · ${r.entries.map((e) => esc(e.stage)).join(", ")}`
  );
}

const PALETTE = ["#b45309", "#1d4ed8", "#047857", "#be123c", "#7c3aed", "#0e7490", "#a16207", "#475569"];

// Posição no ranking acumulado depois de cada etapa, para o top 8 do ranking final.
function trajectoryChart(lines: TrajectoryLine[], stageNames: string[]): string {
  const shown = lines.slice(0, 8);
  if (stageNames.length < 2 || shown.length === 0) return "";
  const maxPos = Math.max(...shown.flatMap((l) => l.positions.filter((p): p is number => p !== null)));
  const W = 720, H = 300, left = 40, right = 110, top = 16, bottom = 40;
  const x = (i: number) => left + (i * (W - left - right)) / (stageNames.length - 1);
  const y = (p: number) => top + ((p - 1) * (H - top - bottom)) / Math.max(1, maxPos - 1);
  const grid = Array.from({ length: maxPos }, (_, i) => i + 1)
    .filter((p) => maxPos <= 12 || p === 1 || p % 5 === 0)
    .map(
      (p) =>
        `<line x1="${left}" x2="${W - right}" y1="${y(p)}" y2="${y(p)}" class="grid"/><text x="${left - 8}" y="${y(p) + 4}" class="axis" text-anchor="end">${p}º</text>`
    )
    .join("");
  const xLabels = stageNames
    .map((n, i) => `<text x="${x(i)}" y="${H - bottom + 20}" class="axis" text-anchor="middle">${esc(n.replace(/ \d{4}$/, ""))}</text>`)
    .join("");
  const paths = shown
    .map((l, idx) => {
      const color = PALETTE[idx % PALETTE.length];
      const pts = l.positions.map((p, i) => (p === null ? null : [x(i), y(p)] as const));
      let d = "";
      let pen = false;
      for (const pt of pts) {
        if (!pt) { pen = false; continue; }
        d += `${pen ? "L" : "M"}${pt[0].toFixed(1)},${pt[1].toFixed(1)} `;
        pen = true;
      }
      const dots = pts
        .filter((pt): pt is readonly [number, number] => pt !== null)
        .map((pt) => `<circle cx="${pt[0]}" cy="${pt[1]}" r="3" fill="${color}"/>`)
        .join("");
      const last = l.positions.at(-1);
      const label =
        last == null ? "" : `<text x="${W - right + 8}" y="${y(last) + 4}" class="legend" fill="${color}">${last}º ${esc(l.name)}</text>`;
      return `<path d="${d}" fill="none" stroke="${color}" stroke-width="2"/>${dots}${label}`;
    })
    .join("");
  return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Posição no ranking depois de cada etapa">${grid}${xLabels}${paths}</svg>`;
}

export function renderRetrospectiveHtml(r: SeasonRetrospective, generatedAt: Date): string {
  const podium = r.ranking.slice(0, 3);
  const h = r.highlights;
  const final = r.finalStage;
  const finalLabel = final ? `${final.name}${final.multiplierLabel ? ` (${final.multiplierLabel})` : ""}` : "";
  const ratedNote = `entre quem jogou pelo menos ${r.minTournamentsForRates} de ${r.totals.stages} etapas`;

  const rankingRows = r.ranking
    .map((row) => {
      const move =
        row.positionBeforeFinal === null
          ? `<span class="muted">estreou</span>`
          : row.positionBeforeFinal === row.position
            ? `<span class="muted">=</span>`
            : row.positionBeforeFinal > row.position
              ? `<span class="up">▲ ${row.positionBeforeFinal - row.position}</span>`
              : `<span class="down">▼ ${row.position - row.positionBeforeFinal}</span>`;
      return `<tr><td class="num">${row.position}º</td><td>${esc(row.name)}</td><td class="num">${formatPoints(row.points)}</td><td class="num">${row.wins}</td><td class="num">${row.tournamentsPlayed}</td><td class="num">${row.positionBeforeFinal ?? "—"}</td><td class="num">${move}</td></tr>`;
    })
    .join("");

  const stageRows = r.stages
    .map(
      (s) =>
        `<tr><td>${esc(s.name)}${s.multiplierLabel ? ` <span class="tag">${esc(s.multiplierLabel)}</span>` : ""}</td><td>${date(s.date)}</td><td class="num">${s.participants}</td><td>${s.champion ? esc(s.champion) : "—"}</td><td class="num">${s.durationMinutes === null ? "—" : minutes(s.durationMinutes)}</td></tr>`
    )
    .join("");

  const moneyRows = [...r.players]
    .sort((a, b) => b.profit - a.profit)
    .map(
      (p) =>
        `<tr><td>${esc(p.name)}</td><td class="num">${p.tournamentsPlayed}</td><td class="num">${formatCurrency(p.totalPaid)}</td><td class="num">${formatCurrency(p.prizes)}</td><td class="num">${formatCurrency(p.bountyCollected)}</td><td class="num ${p.profit >= 0 ? "up" : "down"}">${signed(p.profit)}</td><td class="num">${p.roi === null ? "—" : pct(p.roi)}</td><td class="num">${pct(p.prizedStageRate)}</td></tr>`
    )
    .join("");

  const nemesisRows = r.nemeses
    .map((n) => `<tr><td>${esc(n.victim)}</td><td>${names(n.eliminators)}</td><td class="num">${n.knockouts}</td></tr>`)
    .join("");

  const t = r.totals;

  return `<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="utf-8"><title>Retrospectiva ${esc(r.seasonName)}</title>
<style>
  @page { size: A4; margin: 14mm 12mm; }
  * { box-sizing: border-box; }
  body { font-family: -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif; color: #1c1917; font-size: 10.5pt; margin: 0; }
  h1 { font-size: 26pt; margin: 0 0 2mm; letter-spacing: -0.02em; }
  h2 { font-size: 15pt; margin: 0 0 4mm; padding-bottom: 2mm; border-bottom: 2px solid #b45309; }
  h3 { font-size: 11pt; margin: 6mm 0 2mm; color: #57534e; text-transform: uppercase; letter-spacing: 0.04em; }
  section { break-before: page; }
  .cover { break-before: auto; }
  .subtitle { color: #57534e; font-size: 12pt; margin-bottom: 8mm; }
  .totals { display: grid; grid-template-columns: repeat(4, 1fr); gap: 3mm; margin-bottom: 8mm; }
  .total { border: 1px solid #e7e5e4; border-radius: 3mm; padding: 3mm; }
  .total .v { font-size: 14pt; font-weight: 700; }
  .total .l { color: #78716c; font-size: 8.5pt; }
  .podium { display: grid; grid-template-columns: 1fr 1.2fr 1fr; gap: 4mm; align-items: end; margin: 4mm 0 8mm; }
  .step { text-align: center; border-radius: 3mm 3mm 0 0; padding: 4mm 2mm; background: #fafaf9; border: 1px solid #e7e5e4; }
  .step.p1 { background: #fef3c7; border-color: #f59e0b; padding-top: 8mm; }
  .step .pos { font-size: 20pt; font-weight: 800; color: #b45309; }
  .step .name { font-size: 13pt; font-weight: 700; }
  .step .pts { color: #57534e; }
  .cards { display: grid; grid-template-columns: repeat(3, 1fr); gap: 3mm; }
  .card { border: 1px solid #e7e5e4; border-radius: 3mm; padding: 3mm; break-inside: avoid; }
  .card-title { color: #78716c; font-size: 8.5pt; text-transform: uppercase; letter-spacing: 0.03em; }
  .card-body { font-size: 12pt; font-weight: 700; margin-top: 1mm; }
  .card-detail { color: #57534e; font-size: 9pt; margin-top: 0.5mm; }
  table { width: 100%; border-collapse: collapse; font-size: 9.5pt; }
  th { text-align: left; color: #78716c; font-weight: 600; font-size: 8.5pt; border-bottom: 1px solid #d6d3d1; padding: 1.5mm 2mm; }
  td { border-bottom: 1px solid #f5f5f4; padding: 1.3mm 2mm; }
  tr { break-inside: avoid; }
  .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  th.num { text-align: right; }
  .up { color: #047857; } .down { color: #be123c; } .muted { color: #a8a29e; }
  .tag { background: #b45309; color: white; border-radius: 1mm; padding: 0 1.2mm; font-size: 8pt; font-weight: 700; }
  .chart { width: 100%; height: auto; }
  .chart .grid { stroke: #f0efed; } .chart .axis { font-size: 10px; fill: #78716c; } .chart .legend { font-size: 10.5px; font-weight: 600; }
  .note { color: #57534e; font-size: 9pt; }
  .limits { margin-top: 8mm; border-top: 1px solid #e7e5e4; padding-top: 3mm; }
  .limits li { margin-bottom: 1mm; }
</style></head><body>

<div class="cover">
  <h1>Retrospectiva ${esc(r.seasonName)}</h1>
  <div class="subtitle">SPQTC · ${t.stages} etapas${final ? ` · final: ${esc(finalLabel)}` : ""}</div>
  <div class="totals">
    <div class="total"><div class="v">${t.stages}</div><div class="l">etapas</div></div>
    <div class="total"><div class="v">${num(t.averageParticipants)}</div><div class="l">participantes por etapa</div></div>
    <div class="total"><div class="v">${r.distinctChampions}</div><div class="l">campeões diferentes</div></div>
    <div class="total"><div class="v">${r.players.length}</div><div class="l">jogadores na temporada</div></div>
  </div>
  <h3>Pódio da temporada</h3>
  <div class="podium">
    ${[podium[1], podium[0], podium[2]]
      .map((p) =>
        p
          ? `<div class="step p${p.position}"><div class="pos">${p.position}º</div><div class="name">${esc(p.name)}</div><div class="pts">${formatPoints(p.points)} pts · ${p.wins} vitória${p.wins === 1 ? "" : "s"}</div></div>`
          : "<div></div>"
      )
      .join("")}
  </div>
  <h3>Campeões de etapa</h3>
  <table><thead><tr><th>Etapa</th><th>Data</th><th class="num">Participantes</th><th>Campeão</th><th class="num">Duração*</th></tr></thead><tbody>${stageRows}</tbody></table>
</div>

<section>
  <h2>1. Resultados e ranking</h2>
  <h3>Ranking final</h3>
  <table><thead><tr><th class="num">#</th><th>Jogador</th><th class="num">Pontos</th><th class="num">Vitórias</th><th class="num">Etapas</th><th class="num">Antes da final</th><th class="num">Variação</th></tr></thead><tbody>${rankingRows}</tbody></table>
  <p class="note">A coluna "Antes da final" é a posição no ranking antes de ${final ? esc(finalLabel) : "a última etapa"}. Desempate: pontos, vitórias, melhor posição, nome do cadastro (como a tela de ranking).</p>

  <h3>Consistência</h3>
  <div class="cards">
    ${highlightCard("Mais vitórias", h.mostWins, (v) => `${v} vitória${v === 1 ? "" : "s"}`)}
    ${highlightCard("Mais mesas finais (top 6)", h.mostFinalTables, (v) => `${v} mesas finais`)}
    ${highlightCard("Mais etapas com Prêmio", h.mostPrizedStages, (v) => `${v} etapas com Prêmio`)}
    ${highlightCard("Melhor posição média", h.bestAveragePosition, (v) => `${num(v)}º em média`, ratedNote)}
    ${highlightCard("Mais etapas jogadas", h.mostTournamentsPlayed, (v) => `${v} de ${t.stages}`)}
    ${card("Presença em todas as etapas", r.fullAttendance.length ? names(r.fullAttendance) : `<span class="muted">ninguém</span>`)}
  </div>

  <h3>Trajetória (posição depois de cada etapa, top 8)</h3>
  ${trajectoryChart(r.trajectory, r.stages.map((s) => s.name))}
  <div class="cards">
    ${highlightCard("Liderou por mais etapas", h.mostStagesLeading, (v) => `líder depois de ${v} etapa${v === 1 ? "" : "s"}`)}
    ${r.biggestClimb ? card("Maior subida", esc(r.biggestClimb.name), `${r.biggestClimb.from}º → ${r.biggestClimb.to}º na ${esc(r.biggestClimb.stage)}`) : card("Maior subida", `<span class="muted">—</span>`)}
    ${r.biggestFall ? card("Maior queda", esc(r.biggestFall.name), `${r.biggestFall.from}º → ${r.biggestFall.to}º na ${esc(r.biggestFall.stage)}`) : card("Maior queda", `<span class="muted">—</span>`)}
  </div>
</section>

<section>
  <h2>2. Dinheiro</h2>
  <div class="totals">
    <div class="total"><div class="v">${formatCurrency(t.collected)}</div><div class="l">Arrecadado</div></div>
    <div class="total"><div class="v">${formatCurrency(t.prizePool)}</div><div class="l">Prize pool</div></div>
    <div class="total"><div class="v">${formatCurrency(t.bountyArmed)}</div><div class="l">Bounty armado</div></div>
    <div class="total"><div class="v">${formatCurrency(t.rankingFund)}</div><div class="l">Fundo de ranking</div></div>
  </div>
  <div class="cards">
    ${highlightCard("Maior lucro", h.biggestProfit, signed)}
    ${highlightCard("Maior patrocinador", h.biggestLoss, signed)}
    ${stageRecordCard("Maior Prêmio numa etapa", r.biggestSinglePrize, formatCurrency)}
    ${highlightCard("Mais Prêmios na temporada", h.mostPrizes, formatCurrency)}
    ${highlightCard("Melhor ROI", h.bestRoi, pct, ratedNote)}
    ${highlightCard("Mais aproveitamento", h.bestPrizedStageRate, (v) => `${pct(v)} das etapas com Prêmio`, ratedNote)}
  </div>
  <h3>Por jogador</h3>
  <table><thead><tr><th>Jogador</th><th class="num">Etapas</th><th class="num">Pago</th><th class="num">Prêmios</th><th class="num">Bounty</th><th class="num">Lucro</th><th class="num">ROI</th><th class="num">Etapas com Prêmio</th></tr></thead><tbody>${moneyRows}</tbody></table>
  <p class="note">Lucro = Prêmios + Bounty coletado − (buy-ins + Rebuys + add-ons). Total de Prêmios pagos na temporada: ${formatCurrency(t.prizesPaid)}.</p>
</section>

<section>
  <h2>3. Mesa, Bounty e curiosidades</h2>
  <h3>Caçadores${r.bountyStages ? ` (${r.bountyStages} etapa${r.bountyStages === 1 ? "" : "s"} Bounty Builder)` : ""}</h3>
  <div class="cards">
    ${highlightCard("Mais Knockouts", h.mostKnockouts, (v) => `${v} Knockout${v === 1 ? "" : "s"}`)}
    ${highlightCard("Mais Bounty coletado", h.mostBountyCollected, formatCurrency)}
    ${stageRecordCard("Maior Bounty numa etapa", r.biggestSingleBounty, formatCurrency)}
  </div>
  <h3>Rivalidades</h3>
  ${
    r.mostRepeatedDuel
      ? `<p><strong>Duelo mais repetido:</strong> ${r.mostRepeatedDuel.duels.map((d) => `${esc(d.eliminator)} → ${esc(d.victim)}`).join(", ")} (${r.mostRepeatedDuel.knockouts} Knockouts)</p>`
      : `<p class="muted">Sem Knockouts registrados.</p>`
  }
  ${nemesisRows ? `<table><thead><tr><th>Vítima</th><th>Nêmesis</th><th class="num">Knockouts</th></tr></thead><tbody>${nemesisRows}</tbody></table>` : ""}
  <h3>Rebuys e azares</h3>
  <div class="cards">
    ${highlightCard("Rei do Rebuy", h.mostRebuys, (v) => `${v} Rebuys`)}
    ${highlightCard("Mais vezes na Bolha", h.mostBubbles, (v) => `${v} vez${v === 1 ? "" : "es"}`)}
    ${highlightCard("Mais vezes o primeiro a cair", h.mostFirstOut, (v) => `${v} vez${v === 1 ? "" : "es"}`)}
  </div>
  <h3>Tempo de mesa*</h3>
  <div class="cards">
    ${r.longestStage ? card("Etapa mais longa", esc(r.longestStage.name), minutes(r.longestStage.durationMinutes)) : card("Etapa mais longa", "—")}
    ${r.shortestStage ? card("Etapa mais curta", esc(r.shortestStage.name), minutes(r.shortestStage.durationMinutes)) : card("Etapa mais curta", "—")}
    ${highlightCard("Mais tempo na mesa", h.longestAverageSurvival, (v) => `${minutes(v)} em média`, ratedNote)}
  </div>

  <div class="limits note">
    <strong>Sobre os números</strong>
    <ul>
      <li>Entram só as etapas Encerradas da temporada. Pontos são os gravados em cada etapa, já com o Multiplicador da final.</li>
      <li>O Eliminador só é registrado em etapas Bounty Builder: Caçadores e Rivalidades cobrem ${r.bountyStages} de ${t.stages} etapas.</li>
      <li>* Tempo aproximado: o sistema não guarda o início da etapa, então conta do primeiro buy-in confirmado até a última Eliminação. Quem não caiu (o Campeão, ou quem fechou acordo ainda em jogo) conta até o fim da etapa.</li>
      <li>Médias e percentuais só consideram quem jogou pelo menos ${r.minTournamentsForRates} etapas.</li>
    </ul>
    Gerado em ${new Intl.DateTimeFormat("pt-BR", { dateStyle: "long", timeZone: "America/Sao_Paulo" }).format(generatedAt)}.
  </div>
</section>
</body></html>`;
}
