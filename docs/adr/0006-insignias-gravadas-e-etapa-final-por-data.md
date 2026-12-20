---
status: accepted (Campeão da etapa final e Etapa final substituídos pelo ADR 0007)
date: 2026-12-04
---

# Insígnias gravadas ao Encerrar temporada, com a Etapa final derivada pela data

As Insígnias (Pódio da temporada e Campeão da etapa final) são gravadas no ato de Encerrar temporada, e não recalculadas a cada leitura. A Etapa final é a última etapa Encerrada da temporada por data; entre duas da mesma data, vale a Encerrada por último. Ela não é um campo do torneio nem é a etapa com Multiplicador de pontos diferente de 1x. Escolhemos assim porque uma Insígnia é permanente e aparece em temporadas seguintes. Se fosse recalculada, um torneio antigo editado ou redistribuído mudaria, sem aviso, quem é campeão de uma temporada passada. E o glossário já recusou uma marca de "etapa final" separada (ver Multiplicador de pontos).

## Considered Options

- **Derivar as Insígnias na leitura, a partir do ranking**: sem tabela nova, mas a Insígnia mudaria com qualquer correção num torneio antigo, e "temporada acabou" não tem marca hoje (`isActive` só diz qual é a atual). Rejeitada.
- **Etapa final = etapa com multiplicador diferente de 1x**: quebra quando houver duas etapas com peso, ou nenhuma. Rejeitada.
- **Marca "etapa final" no torneio**: um campo a mais para esquecer de ligar, contra a decisão do Multiplicador. Rejeitada.
- **Gravar no Encerrar temporada, com a Etapa final pela data** (escolhida).

## Consequences

- Encerrar temporada trava a temporada: ela não volta a ser a ativa, e seus torneios não são criados, editados nem redistribuídos. Assim o ranking não diverge das Insígnias gravadas.
- Corrigir um erro depois exige Reabrir temporada, que apaga as Insígnias dela e destrava os torneios. Encerrar de novo grava as Insígnias outra vez.
- Empate total em pontos, vitórias e melhor posição divide a posição do Pódio. O desempate por nome do ranking não decide Insígnia.
- Temporadas antigas recebem Insígnias retroativas sendo encerradas, desde que o ranking delas esteja completo no app.
