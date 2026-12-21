---
status: accepted
date: 2026-12-20
---

# Só a Insígnia de Pódio; sai o Campeão da etapa final

Substitui a parte do ADR 0006 sobre o Campeão da etapa final e a Etapa final. O resto do 0006 (Insígnias gravadas ao Encerrar temporada, trava, Reabrir) continua valendo.

A única Insígnia passa a ser o Pódio da temporada (1º, 2º e 3º do ranking final). O grupo quer o reconhecimento pela temporada inteira, não por uma noite. O 1º da temporada recebe também o selo PRO. O PRO é só a forma de mostrar o Pódio de 1º, não é uma Insígnia gravada à parte.

As Insígnias aparecem como troféus nas cores de medalha (ouro, prata e bronze) ao lado do nome do Jogador em todas as telas, não só no ranking.

## Consequences

- Encerrar temporada não grava mais o Campeão da etapa final. A migration 0013 apaga os já gravados. A coluna `badges.tournament_id`, que ficou sem uso, saiu no deploy seguinte, pela migration 0014 (expand/contract, ADR 0004).
- A Etapa final deixa de ser um termo do domínio. `tournaments.finished_at` continua gravado: diz quando o torneio foi Encerrado.
- O PRO é derivado do Pódio de 1º na leitura. Reabrir e Encerrar de novo o recalculam junto com o Pódio.
