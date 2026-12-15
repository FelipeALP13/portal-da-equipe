# 13. Painel da liderança

[← Índice](README.md)

## Para que serve

O **Painel** junta os números da equipe para acompanhar o trabalho, prestar contas aos clientes e preparar reuniões. Substitui o dashboard da planilha da liderança.

Abra **Painel** no menu. A tela tem as abas **Visão geral**, **Minha rotina**, **Modo Daily**, **Gráficos**, **Equipe** (administradores e líderes de time), **Prazos e gargalos**, **Registros**, **Relatório do mês**, **Por cliente** e **Qualidade do Suporte**.

## O que você vê no Painel

No Painel, cada pessoa vê as demandas e os chamados que a regra abaixo permite. Os números, os filtros, os relatórios e o detalhe de cada registro usam só isso.

- **Administradores** veem tudo.
- **Líderes de time** veem o que é dos times que lideram: o que está no time deles ou com alguém desses times como responsável ou participante. Também veem o que é deles.
- **Os demais** (perfil Membro ou Somente leitura) veem o que é deles, ou seja, em que são **responsáveis**, **participantes** (responsável adicional ou apoio), **quem abriu** o chamado ou **quem criou** a demanda. Veem também a **fila sem responsável** dos seus times, para poder assumir. **Não veem** o que está com outro colega.

Casos que costumam gerar dúvida:

- Demanda ou chamado **sem time** só aparece para quem está ligado a ele e para os administradores.
- Quem faz parte de mais de um time vê a soma das regras de cada um.
- Chamado vindo do **Jira** ou do **AtendeChat** não tem solicitante no Portal: aparece para o responsável e na fila do time.
- Os **encaminhamentos** seguem a mesma regra: você vê os que são seus (responsável ou quem criou) e os ligados a registros que você vê.
- Quem está **desativado** não vê nada.

> Por enquanto, esta regra vale **só no Painel**. As telas **Demandas** e **Chamados**, a busca e os demais lugares continuam mostrando tudo, como antes. A mudança neles virá em outra etapa.

## Filtros

Em **Visão geral**, **Modo Daily**, **Gráficos**, **Equipe**, **Prazos e gargalos** e **Registros**, escolha o **Período**, o tipo (**Demandas e chamados**, **Só demandas** ou **Só chamados**), cliente, time, responsável, status, prioridade e categoria. No celular, os filtros ficam no botão **Filtros**. **Parado: 5 dias** define depois de quantos dias sem mudança ou comentário um registro conta como parado (3, 5 ou 10). **Limpar filtros** volta ao começo.

O período vale para o que **aconteceu** (concluídas, resolvidos, novas entradas). Os números de **Agora** mostram a situação deste momento.

## Atualização

**Atualizado às** mostra o horário dos dados. O Painel atualiza sozinho a cada 5 minutos enquanto está aberto, e **Atualizar** busca na hora. Se a busca falhar, os dados anteriores continuam na tela, com aviso. Se uma conta do Jira estiver com erro ou parada, o Painel avisa.

## Visão geral

**Agora**: Demandas em aberto, Chamados em aberto, Demandas em andamento, Chamados em atendimento, Aguardando terceiros, Bloqueados, Atrasados, Perto de vencer, Sem responsável e Sem movimentação.

**No período**: Demandas concluídas, Chamados resolvidos e Novas entradas.

Clique num número para ver os registros dele na aba **Registros**.

Como cada um é contado:

- **Atrasados**: demanda com o prazo vencido; chamado fora do prazo de resposta ou de solução, ou com o prazo do Jira vencido.
- **Perto de vencer**: prazo em até 3 dias, ou chamado no último quarto do prazo.
- **Bloqueados**: demandas com status **Bloqueado** ou esperando outra demanda. Chamados não têm esse status.
- **Sem responsável**: ninguém no Portal nem no Jira.
- **Sem movimentação**: em aberto e sem mudança nem comentário há pelo menos os dias escolhidos em **Parado**.

Abaixo vêm os quadros de demandas, com os mesmos filtros: **Demandas por status**, **Resumo por origem** e Projetos por farol, **Prazos vencidos** e **Bloqueadas e aguardando**.

Botões:

- **Resumo no WhatsApp**: abre o WhatsApp com o resumo da semana do time escolhido.
- **Exportar Excel**: baixa o painel com os filtros escolhidos.

## Minha rotina

Mostra só o que é seu, em três grupos. O que está com o seu time, sem responsável, não entra aqui: fica na aba **Registros**.

- **Sob minha responsabilidade**: você é o responsável principal (o primeiro responsável da demanda ou o responsável do chamado).
- **Participo**: você é responsável adicional ou apoio de uma demanda.
- **Esperam uma ação minha**: chamados resolvidos que você abriu e ainda não avaliou, e encaminhamentos da reunião em que você é o responsável.

Cada um dos dois primeiros grupos separa **Atrasadas**, **Para hoje** e **Próximos 7 dias**. **Mais adiante e sem prazo** fica recolhido. A tela só mostra: para mudar algo, clique no registro e use a tela da demanda ou do chamado.

## Modo Daily

Roteiro para a reunião diária. É diferente da [Daily de segunda](02-visao-geral.md#daily-de-segunda), em que cada pessoa escreve a própria semana.

- **Resumo**: o que foi concluído e o que chegou desde o último dia útil, o que está em andamento, atrasado, bloqueado ou sem responsável, e os encaminhamentos vencidos. Clique num número para ver os registros. O período dos filtros não vale aqui.
- **Encaminhamentos**: as decisões da reunião que você pode ver (veja [O que você vê no Painel](#o-que-você-vê-no-painel)).
- **Pontos de atenção**: atrasados, SLA estourado ou perto, bloqueados, urgentes sem responsável e parados, cada um com o motivo.
- **Pessoa por pessoa** (administradores e líderes de time): clique no nome para ver o que está fazendo, concluiu, travou ou atrasou.

### Registrar um encaminhamento

1. Clique em **Novo encaminhamento**, ou em **Encaminhar** num ponto de atenção.
2. Escolha a **Demanda ou chamado** e escreva **O que ficou decidido**.
3. Escolha o **Responsável** e o **Prazo**.
4. Clique em **Registrar**.

Depois, use **Concluir**, **Editar**, **Cancelar encaminhamento** ou **Reabrir**. **Histórico** mostra quem mudou o quê. **Encerrados em 30 dias** mostra os concluídos e cancelados recentes. O responsável não recebe aviso no sino.

## Gráficos

Mostra como o trabalho andou no período e como está distribuído. Demandas e chamados têm gráficos separados.

**Evolução**, por dia, semana ou mês, conforme o tamanho do período:

- **Entradas e saídas**: quantos chegaram e quantos foram concluídos ou resolvidos.
- **Em aberto**: quantos estavam em aberto no fim de cada trecho.
- **Atrasados**: quantos estavam em aberto com o prazo vencido. Em chamados vale o prazo de solução (ou o do Jira, se vence antes).
- **Tempo de solução**: média de dias da abertura à conclusão.

**Em aberto agora**: **Por status**, **Por prioridade**, **Por cliente** e, para administradores e líderes de time, **Por responsável**.

Clique numa barra para ver os registros dela em **Registros**; o botão com **×** tira o recorte. Passe o mouse para ver o número, ou abra **Ver em tabela**.

> A evolução é calculada com as datas que cada registro tem hoje: uma mudança de prazo ou de urgência não fica guardada no passado, e cancelados ficam de fora. Por isso os atrasados de hoje podem não ser iguais ao cartão **Atrasados**.

## Equipe

Só para administradores e líderes de time. Serve para ver quem está carregado e onde pedir ajuda.

- **Pessoas** ou **Times** escolhe o agrupamento.
- Cada linha mostra: em aberto (e a parte do total), demandas, chamados, urgentes (prioridade crítica ou alta), em andamento, aguardando, bloqueados, atrasados, parados, concluídos no período e horas estimadas.
- Clique num número azul para ver os registros dele em **Registros**.
- **Sem responsável** e **(só no Jira)** aparecem em linhas próprias. Quem está ausente aparece marcado.
- **Exportar Excel** baixa a tabela.

Demanda com dois responsáveis conta para os dois, com as horas inteiras. Chamados não têm horas estimadas. A quantidade sozinha não mede produtividade.

Abaixo ficam a **Carga do time por dia** e a carga por colaborador.

## Prazos e gargalos

- Números clicáveis: demandas e chamados atrasados ou perto de vencer, SLA estourado ou perto de estourar, aguardando retorno, sem responsável e sem movimentação.
- **Chamados: tempos e SLA**: média, mediana e percentual no prazo da primeira resposta e da solução, no período.
- **Demandas: entregas**: concluídas no período, tempo médio até concluir e quantas saíram no prazo. Demandas não têm SLA.
- **Tempo em cada status**: quantos estão em cada um agora, há quanto tempo, e quanto cada passagem costuma durar.
- **Há mais tempo no mesmo status**: os dez registros em aberto parados há mais tempo no status. Clique para abrir.

> Os tempos usam só o que o Portal registrou. Demanda importada de planilha aparece como **sem data**. Em demandas, o tempo antes da primeira mudança de status não entra na duração média. Em chamados do Jira, o que aconteceu antes de chegarem ao Portal não aparece. Os tempos são em dias corridos.

## Registros

Demandas e chamados na mesma lista, atrasados e mais urgentes primeiro. A coluna **No status há** mostra há quanto tempo o registro em aberto está no status atual (— quando não há histórico). Clique numa linha para ver descrição, solicitante, datas, impedimentos e as últimas movimentações. **Abrir demanda** ou **Abrir chamado** leva ao registro. **Exportar Excel** baixa a lista que está na tela.

Em chamados do Jira, o responsável e o prazo de lá aparecem marcados com **Jira**. Quando o Jira não tem, o Portal diz **sem responsável no Jira** ou **Jira: sem prazo**; **ainda não buscado** quer dizer que o item não foi lido de novo desde que o Portal passou a trazer esses campos. Na coluna **Prazo**, quando o prazo do Portal vence antes, o do Jira aparece embaixo. Se há chamados do Jira e nenhuma conta ativa, o Painel avisa que eles não são atualizados.

> Demandas não têm SLA: usam o próprio prazo. Demandas importadas de planilha não têm o histórico anterior à importação.

## Relatório do mês

Um resumo pronto do mês, para o fechamento ou a reunião:

- **Demandas abertas no mês**, **Demandas entregues**, **Atrasadas**, **Chamados**, **Solução no prazo**, **Satisfação** e **Projetos ativos**;
- **Por cliente**: demandas e chamados abertos e concluídos no mês;
- demandas abertas com prazo vencido e projetos com previsão vencida.

Escolha o mês e clique em **Baixar Excel do mês** para o arquivo completo.

## Por cliente

Demandas concluídas, em aberto, atrasadas e horas de cada cliente, para prestar contas ou faturar. Navegue com **Mês anterior** e **Próximo mês**, ou escolha **Tudo**. **Exportar Excel** baixa a tabela.

Em **Por cliente**, o Excel traz os lançamentos com o nome de cada pessoa só para administradores e líderes de time.

> Você vê as horas só das demandas que aparecem para você no Painel. O nome e a anotação de cada lançamento só aparecem para administradores, para líderes (quanto à equipe que lideram) e para quem fez o lançamento.

> As horas importadas das planilhas antigas não têm data: aparecem só em **Tudo**. A partir da importação, cada lançamento entra no mês em que o trabalho foi feito.

## Qualidade do Suporte

Prazos de resposta e de solução dos chamados:

- **Abertos**, **Resolvidos**, **1ª resposta no prazo**, **Solução no prazo**, **Tempo médio de solução**, **Em aberto agora** e **Fora do prazo agora**;
- **Satisfação**: notas dos chamados resolvidos no período, dadas pelo cliente (pelo link de avaliação) e por quem abriu na equipe;
- tabelas **Por time** e, para administradores e líderes de time, **Por pessoa**;
- **Mês a mês**: abertos, resolvidos e percentual de solução no prazo nos últimos 6 meses.

Os prazos usados estão em [Chamados](05-chamados.md#prazos-sla). **Exportar Excel** baixa os números.

## Quem pode

| Ação | Administrador | Membro | Somente leitura |
| --- | --- | --- | --- |
| Ver o painel (menos a aba **Equipe**) | Sim | Sim | Sim |
| Ver, no Painel, demandas e chamados de outras pessoas | Todos | Só o que é seu e a fila do seu time (líder de time: também o dos times que lidera) | Só o que é seu e a fila do seu time (líder de time: também o dos times que lidera) |
| Abrir a aba **Equipe** | Sim | Só líder de time | Só líder de time |
| Ver os encaminhamentos | Todos | Os seus e os ligados ao que você vê | Os seus e os ligados ao que você vê |
| Registrar, editar e cancelar encaminhamentos | Sim | Só líder de time | Não |
| Concluir e reabrir um encaminhamento | Sim | Líder de time ou o responsável | Não |
| Ver carga e números por pessoa, e filtrar por qualquer responsável | Sim | Só líder de time | Só líder de time |
| Exportar Excel e enviar o resumo no WhatsApp | Sim | Sim | Sim |
