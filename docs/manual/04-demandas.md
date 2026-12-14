# 4. Demandas

[← Índice](README.md)

## Para que serve

**Demandas** são as tarefas da equipe: o que precisa ser feito, por quem, para qual cliente e até quando. Cada demanda tem um código (ex.: **DEM-12**), responsáveis, prazo, checklist, horas trabalhadas e uma conversa própria. Substitui as planilhas de demandas diárias.

## As telas de Demandas

Abra **Demandas** no menu. No topo você escolhe:

- **Quais**: **Todas**, **Do meu time** ou **Minhas** (as que você é responsável ou apoia).
- **Visualização**:
  - **Lista**: demandas agrupadas por status.
  - **Quadro**: colunas por status. **Arraste** uma demanda de uma coluna para outra para mudar o status. O quadro ocupa a altura da tela: cada coluna rola por dentro e a barra de baixo anda de lado (ou segure **Shift** e use a roda do mouse). Arrastando um cartão até a borda, o quadro rola sozinho até o status que você quer.
  - **Semana**: os dias da semana com as demandas de cada dia. Mostra também as **Atrasadas** e as **Sem prazo**. Arraste uma demanda para outro dia para mudar o prazo. Navegue com **Semana anterior** e **Próxima semana**.
- **Busca**: por título, código (ex.: DEM-12) ou cliente.
- **Filtros**: pessoa (ou **Sem responsável**), cliente ou projeto, categoria, time e prioridade.

No topo da tela aparece **Minhas demandas**, com as suas em aberto e as atrasadas.

### Status de uma demanda

**Backlog** → **A Fazer** → **Fazendo** → **Em Validação** → **Concluído**. No caminho ela pode ficar **Aguardando Resposta**, **Bloqueado** ou **Pausado**. Demandas que não serão feitas ficam **Cancelado**.

Demanda **Pausado** não tem prazo: ao pausar, o **Prazo** é apagado e a demanda deixa de contar como vencida. O campo fica bloqueado enquanto ela estiver pausada. Ao retomar, mude o status e defina um novo prazo.

### Prioridades

**Crítica**, **Alta**, **Média**, **Baixa** ou sem prioridade.

## Movimentar várias demandas de uma vez

1. Na **Lista**, clique em **Selecionar**.
2. Marque as demandas, ou use **Selecionar todas**. Só entram as demandas que estão à vista: grupo recolhido e demanda escondida pelo filtro ficam de fora.
3. Clique em **Movimentar** e escolha o destino: **Status**, **Time** e/ou **Responsável**. O que ficar em **Não mudar** continua como está.
4. Clique em **Continuar**, confira a lista e clique em **Confirmar movimentação**.
5. O resultado mostra quais foram movimentadas, quais já estavam assim e quais deram erro, com o motivo.

Atenção:

- O **Responsável** escolhido substitui todos os responsáveis atuais. **Ninguém** tira todos. O apoio continua.
- Demanda **Pausada** perde o prazo.

## Criar uma demanda

1. Clique em **Nova demanda** (ou aperte a tecla **C**, ou use **+ Criar → Nova demanda**). Nas colunas do quadro e nos dias da semana há um **+** que já cria no status ou no dia certo.
2. Se quiser, clique em **Usar um modelo** para começar com categoria, time, prioridade e checklist prontos. Ou **Começar do zero**.
3. Preencha o **Título da demanda**.
4. Escolha os **Responsáveis** e, se houver, o **Resp. Suporte** (quem apoia). O Portal avisa se a pessoa está de férias ou ausente no período.
5. Defina **Status**, **Prioridade**, **Cliente / Projeto**, **Categoria**, **Time**, **Projeto grande** e **Sprint**, se fizer sentido. A **Categoria** vem de uma lista pronta: Atendimento, Incidente, Solicitação, Bug, Desenvolvimento, Melhoria, Análise, Homologação, Deploy, Reunião, Rotina interna, Suporte, Treinamento e Marketing/Design. Os **Times** são criados em [Pessoas](11-pessoas.md).
6. Defina o prazo. Os **Atalhos de prazo** preenchem datas comuns com um clique. Em **Período**, escolha **Manhã**, **Tarde** ou qualquer hora.
7. Se quiser, informe **Horas estimadas** e a **Origem / Ticket** (ex.: "WhatsApp", "TICKET-663").
8. Escreva a descrição e, se quiser, clique em **Adicionar checklist** (um passo por linha).
9. Clique em criar. **Ctrl + Enter** também cria. **Esc** fora dos campos fecha a janela.

O texto digitado não se perde se você fechar sem querer: ao abrir de novo, ele continua lá.

## Trabalhar numa demanda

Clique numa demanda para abrir o painel lateral. Ali você pode:

- **Mudar qualquer campo** (status, prioridade, prazo, responsáveis...). A mudança é salva na hora.
- **Descrição** e **OBS / Impedimentos**: anotações livres.
- **Checklist**: marque os passos feitos. Use **Adicionar** (ou "Novo passo" e Enter), **Subir**, **Descer** e **Apagar**.
- **Dependências**: em **Depende de outra demanda**, busque pelo código (DEM-0012) ou parte do título. A demanda mostra **Só começa depois de** (as que precisam terminar antes) e **Quem espera por esta**. Enquanto houver dependência em aberto, aparece um cadeado com "Aguardando".
- **Anexos**: envie arquivos e imagens da demanda. Clique para **Abrir** ou **Baixar**. Os arquivos que vão junto de um comentário ficam no próprio comentário, separados destes.
- **Atividade**: comentários e o histórico do que mudou. Escreva **@** para **mencionar** alguém: a pessoa recebe aviso no sino.
- **Imagens e arquivos no comentário**: para anexar a um comentário, clique em **Anexar**, arraste os arquivos para o campo ou **cole um print** (Ctrl+V) com o cursor no campo do comentário. Antes de enviar, você vê uma prévia de cada arquivo e pode tirar o que não quiser (botão **x**). Cada comentário aceita até 10 arquivos de até 10 MB (imagens, PDF, Word, Excel, texto e outros tipos aceitos nos anexos). Fotos grandes são reduzidas sozinhas antes de enviar, o texto do print continua legível. O comentário pode ir só com imagem, sem texto. Depois de publicado, clique na miniatura para ver a imagem maior (as setas do teclado passam para a próxima e **Esc** fecha). Se algum arquivo não puder ser enviado, o comentário já fica publicado e aparecem os botões **Tentar de novo** e **Deixar sem os arquivos**.
- **Repetir**: veja abaixo.
- **Horas**: veja abaixo.

## Lançar horas

Na demanda, na seção **Horas**:

1. Escolha o **Dia trabalhado**.
2. Informe as horas, por exemplo **1,5** ou **1:30**.
3. Se quiser, escreva **O que foi feito**.
4. Salve. Para corrigir, exclua o lançamento e faça de novo.

**Horas anteriores** guarda as horas que vieram das planilhas antigas. Se a importação trouxe um valor fora do normal, a demanda mostra o aviso "Horas importadas fora do normal: revise". Corrija em **Horas anteriores**; o aviso some quando o valor for salvo.

### Cronômetro

1. Na demanda, clique em **Iniciar cronômetro**. Ele conta enquanto você trabalha e aparece na barra do topo em qualquer tela.
2. Clique em **Parar**. O Portal mostra as **Horas a lançar**; escreva o que foi feito e confirme. Vira um lançamento de hoje.
3. Se não quiser lançar, use **Continuar contando** ou **Descartar**.

Só um cronômetro roda por vez. Se você tentar iniciar outro, o Portal avisa em qual demanda o primeiro está rodando.

## Demandas que se repetem

Para tarefas que voltam sempre (fechamento, backup, relatório):

1. Na demanda, abra **Repetir**.
2. Escolha a **Frequência**: **Toda semana** ou **Todo mês** (no mês, até o dia 28, para valer em todos os meses).
3. Defina o **Prazo da cópia** e salve.

O Portal cria uma cópia com os mesmos responsáveis e o mesmo checklist. Para parar, use **Parar de repetir**.

## Modelos de demanda

Um modelo já traz categoria, time, prioridade e os passos do checklist. Ele aparece em **Nova demanda → Usar um modelo**.

Para manter os modelos (administradores): no menu **⋯** da tela de Demandas, abra **Modelos de demanda**. Use **Novo modelo**, **Editar** ou **Excluir**. Se a lista estiver vazia, **Criar modelos de exemplo** traz três modelos (implantação de cliente, publicação de versão e novo colaborador) para você ajustar. Mudar um modelo não altera as demandas já criadas com ele.

## Clientes e projetos (lista)

É a lista que aparece no campo **Cliente / Projeto**. Administradores mantêm a lista no menu **⋯ → Clientes e projetos**: **Novo cliente ou projeto**, renomear e desativar. Desativar tira o nome dos menus sem mexer nas demandas antigas.

## Exportar e importar

- **Exportar Excel** (menu **⋯**): baixa as demandas que estão na tela, com os filtros e a busca aplicados.
- **Importar planilhas** (menu **⋯**, só administradores): traz as planilhas antigas de demandas. Veja [Importar e exportar planilhas](16-importar-exportar.md).

## Excluir

Só administradores excluem demandas (ícone de lixeira no painel da demanda). Para tirar uma demanda do caminho sem apagar, use o status **Cancelado**.

## Quem pode

| Ação | Administrador | Membro | Somente leitura |
| --- | --- | --- | --- |
| Ver demandas | Sim | Sim | Sim |
| Criar e editar demandas, checklist e dependências | Sim | Sim | Não |
| Movimentar várias demandas de uma vez | Sim | Sim | Não |
| Comentar e anexar arquivos (na demanda e nos comentários) | Sim | Sim | Não |
| Excluir um comentário (os arquivos dele vão junto) | Qualquer um | Os seus | Não |
| Excluir um anexo | Qualquer um | Os que enviou | Não |
| Lançar horas | Para qualquer pessoa | Só as suas | Não |
| Usar o cronômetro | Sim | Sim | Não |
| Manter modelos e a lista de clientes e projetos | Sim | Não | Não |
| Importar planilhas de demandas | Sim | Não | Não |
| Excluir demandas | Sim | Não | Não |
