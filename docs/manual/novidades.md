# Novidades

[← Índice](README.md)

O que mudou no Portal, do mais novo para o mais antigo, em linguagem de quem usa. Cada entrada aponta para o capítulo do manual que explica a mudança.

<!--
Como registrar (para quem altera o Portal):
- Toda mudança que altera tela, fluxo ou permissão ganha uma linha aqui, no mesmo commit.
- Use a data do dia (AAAA-MM-DD) como título. Se a data já existe, acrescente a linha embaixo dela.
- Escreva o que a pessoa nota na tela, não o detalhe técnico. Sem nomes reais de pessoas ou clientes.
- Termine com o link do capítulo: ([Demandas](04-demandas.md)).
- Correções internas que não mudam nada para quem usa não entram.
-->

## 2026-12-14

- **Painel, o que cada pessoa vê:** no Painel, quem não é administrador passa a ver só as demandas e os chamados que são seus, mais a fila sem responsável dos seus times (líderes de time veem os dos times que lideram). Vale também para os relatórios e os encaminhamentos da Daily. Por enquanto só no Painel ([Painel da liderança](13-painel-da-lideranca.md#o-que-você-vê-no-painel)).
- **Painel, nova aba Minha rotina:** o que é seu, atrasado, para hoje e próximos prazos, e o que espera uma ação sua ([Painel da liderança](13-painel-da-lideranca.md#minha-rotina)).
- **Vários prints no relato de problema**: em **Reportar problema** dá para anexar até 5 imagens de uma vez ou aos poucos, ver as miniaturas, tirar uma antes de enviar e ampliar depois. Só quem relatou e os administradores abrem os prints novos ([Primeiros passos](01-primeiros-passos.md#reportar-um-problema-no-portal)).
- **Demandas**: nova categoria **Marketing/Design** ([Demandas](04-demandas.md)).
- **IA conectada**: um pedido de chamado repetido em até 10 minutos agora também é reconhecido quando o chamado já está **Em atendimento** ou **Aguardando**, sem mudar nada nele ([Primeiros passos](01-primeiros-passos.md#conectar-uma-ia-mcp)).
- **Planejamento Anual, mais recursos**: aba **Planejamento** no Painel, indicação na demanda que faz parte do plano, avisos de prazo no sino e importação por planilha ([Planejamento Anual](19-planejamento-anual.md)).
- **Planejamento Anual, acompanhamento**: barras de andamento, resumo por time, avisos de atraso e pendências, ligação com demandas, projetos e metas, e histórico ([Planejamento Anual](19-planejamento-anual.md)).
- **Planejamento Anual**: o administrador já pode ligar o módulo em **Administração → Módulos**; administradores e líderes montam o plano do ano com objetivos, iniciativas, checklist e documento oficial ([Planejamento Anual](19-planejamento-anual.md)).
- **Anexos do Jira no chamado**: os arquivos que estão no item do Jira aparecem no quadro **Anexos no Jira**, para abrir e baixar ([Chamados](05-chamados.md)).
- **Chamado aberto, lateral nova**: os prazos ficam no alto, com uma barra do tempo que já passou, e o **Status** e a **Urgência** aparecem todos à vista para mudar com um clique ([Chamados](05-chamados.md)).

## 2026-12-11

- **Tema de Natal**: de 29 de novembro a 10 de janeiro o Portal veste um tema de Natal inspirado em um painel de festas: fundo creme, menu verde-pinheiro com flocos, títulos em serifa, cartões vermelho e verde na Visão geral, a tela de entrada também decorada, um tema só (sem versão clara e escura) com letras conferidas para leitura, enfeites no Calendário (24/12, 25/12, 31/12, 01/01, 06/01 e 10/01), o fundo **Natal** já como padrão no chat, um aviso de recesso na Escala (18/12 a 03/01, volta em 04/01, suporte de plantão) e boas festas no sino em 24/12 e 31/12. Ele muda sozinho do Advento para o Tempo do Natal, dá para voltar ao visual padrão pela foto no topo (**Tema**) e ele some em 11 de janeiro ([Tema de Natal](02-visao-geral.md#tema-de-natal)).
- **IA conectada, mais cuidado ao repetir pedidos**: ao repetir um pedido de chamado, a IA só reaproveita o que ainda está aberto e idêntico, nunca troca o responsável de outra pessoa e não escolhe cliente inativo para uma demanda nova ([Primeiros passos](01-primeiros-passos.md#conectar-uma-ia-mcp)).
- **IA conectada não abre dois chamados iguais ao mesmo tempo**: se a IA fizer dois pedidos idênticos no mesmo instante, o Portal registra só um chamado e responde o mesmo nos dois ([Primeiros passos](01-primeiros-passos.md#conectar-uma-ia-mcp)).
- **Imagens e arquivos nos comentários das demandas**: anexe, arraste ou cole um print no comentário, veja a prévia antes de enviar e clique na miniatura para ampliar ([Demandas](04-demandas.md#trabalhar-numa-demanda)).

## 2026-12-10

- **IA conectada preenche mais campos**: ao criar ou mudar demandas, define também responsáveis, apoio, time, categoria e descrição; em chamados, define o responsável logo depois de abrir (se você puder atender o time) e muda título, descrição e cliente. A IA consulta pessoas, times e categorias válidos e não adivinha nomes repetidos ([Primeiros passos](01-primeiros-passos.md#conectar-uma-ia-mcp)).

## 2026-12-09
- **Menu da Administração** com ícone e uma linha de explicação em cada item, para distinguir melhor Marca, Módulos, Chamados e Integrações ([Administração](17-administracao.md)).
- **Perguntar à base**: pergunte em linguagem comum e receba a resposta com as fontes (artigo, página do PDF ou seção). Vem desligado; o administrador liga em Administração ([Base de conhecimento](08-base-de-conhecimento.md#perguntar-à-base-ia), [Administração](17-administracao.md#perguntar-à-base-ia)).

- **Arquivo Markdown (.md) na base de conhecimento**: o texto do arquivo vira um artigo formatado; o botão **Enviar PDF** agora se chama **Enviar arquivo** e aceita PDF e Markdown ([Base de conhecimento](08-base-de-conhecimento.md#enviar-um-arquivo-markdown)).
- **PDF na base de conhecimento**: envie um PDF, veja o arquivo desenhado na tela e o texto por página, abra, baixe e troque o arquivo guardando as versões ([Base de conhecimento](08-base-de-conhecimento.md#enviar-um-pdf)).
- **Base de conhecimento com links, categoria e permissão**: adicione páginas da internet como artigo, escolha quem pode ler (toda a equipe ou só alguns times), veja a origem e a situação da leitura e volte a versões anteriores ([Base de conhecimento](08-base-de-conhecimento.md)).

## 2026-12-08

- **Sistemas**: novo item no menu com os endereços da equipe, abrir em nova aba e senha criptografada liberada por time ([Sistemas](18-sistemas.md)).
- **Tipos de chamado editáveis**: renomear, criar e desativar em **Administração → Chamados** ([Administração](17-administracao.md#tipos-de-chamado)).
- **Prazos de SLA editáveis** em **Administração → Chamados**; cada chamado mantém o prazo com que nasceu ([Administração](17-administracao.md#prazos-dos-chamados)).
- **Aparência e tela de entrada personalizáveis**: cores dos temas, fontes, cantos, textos, fundo e abajur do login, com prévia ([Administração](17-administracao.md#marca-do-portal)).
- **Marca com rascunho e publicação**: prévia, logo para fundo escuro, ícone da aba, suporte e rodapé, e versões que dá para restaurar ([Administração](17-administracao.md#marca-do-portal)).
- **Auditoria mais completa**: antes e depois das mudanças, resultado, origem, tentativas sem permissão, filtro por resultado e páginas ([Administração](17-administracao.md#histórico-de-ações)).
- **Administração reorganizada**, com menu próprio: visão geral, usuários, times, perfis e permissões, marca, módulos, integrações, auditoria e dados ([Administração](17-administracao.md)).
- **Visão geral** abre sempre do começo da página ([Visão geral](02-visao-geral.md)).
- Tabelas ajustadas em telas menores (**Acessos**, **Projetos**, histórico da **Administração** e relatórios) e o contorno duplo no campo da tela de entrada corrigido ([Primeiros passos](01-primeiros-passos.md)).
- **Painel: Modo Daily**: roteiro da reunião diária com resumo, pontos de atenção e **encaminhamentos** com responsável, prazo e histórico ([Painel](13-painel-da-lideranca.md#modo-daily)).

## 2026-12-07

- **Painel: Gráficos**: entradas e saídas, em aberto, atrasados e tempo de solução no período, e o que está em aberto por status, prioridade, cliente e responsável. Cada barra abre os registros ([Painel](13-painel-da-lideranca.md#gráficos)).
- **Painel: Equipe e Prazos e gargalos**: carga por pessoa e por time (administradores e líderes), SLA, tempos de atendimento e entrega, tempo em cada status e registros parados (3, 5 ou 10 dias). A carga por dia saiu da Visão geral para a aba **Equipe** ([Painel](13-painel-da-lideranca.md#equipe)).
- **Painel com demandas e chamados**: filtros, 12 números clicáveis, aba **Registros**, atualização a cada 5 minutos e responsável e prazo do Jira. A carga por pessoa passa a aparecer só para administradores e líderes de time ([Painel](13-painel-da-lideranca.md)).
- **Usuários dentro de Pessoas**: administradores criam e editam acessos na própria tela **Pessoas** ([Administração](17-administracao.md#usuários-e-permissões)).
- Telas alinhadas: filtros de **Incidentes**, **Avaliações e metas** e **Equipamentos**, lista de **Pessoas**, cabeçalho de **Projetos**, números do **Painel** e o topo, que não deixa mais o conteúdo passar por trás ([Primeiros passos](01-primeiros-passos.md#conhecendo-a-tela)).
- **Quadro** de Demandas e Chamados cabe na altura da tela, com barra de rolagem à vista; arrastar um cartão até a borda rola o quadro ([Demandas](04-demandas.md#as-telas-de-demandas)).
- **Meu perfil** maior e organizado em seções ([Primeiros passos](01-primeiros-passos.md#meu-perfil)).
- **Visual novo para todo mundo**: menu lateral com os nomes, sua foto no topo (perfil, tema, ajuda e sair), Visão geral com gráficos e atividade recente e, no celular, uma barra de atalhos embaixo. **Calendário** fica dentro de **Agenda**, **Sprints** dentro de **Projetos e sprints**, **Reportar problema** dentro de **Ajuda** e os **usuários** dentro de **Pessoas**, na aba **Acessos** (só administradores) ([Primeiros passos](01-primeiros-passos.md#menu-lateral)).
- **Movimentar várias demandas** de uma vez: status, time e responsável, com confirmação e resultado de cada uma ([Demandas](04-demandas.md#movimentar-várias-demandas-de-uma-vez)).
- **No celular**, o chat não fica mais atrás da barra de baixo.
- **Telas padronizadas**: abas e campos com o mesmo desenho e tamanho em todo o Portal, cores antigas trocadas pela cor do Portal e ajustes no celular em **Usuários** e **Painel** ([Primeiros passos](01-primeiros-passos.md)).

## 2026-12-04

- **Movimentar vários chamados** de uma vez, com confirmação e resultado de cada um ([Chamados](05-chamados.md#movimentar-vários-chamados-de-uma-vez)).
- **Chamados separados por origem** em abas ([Chamados](05-chamados.md#abas-por-origem)).
- **IA conectada**: usa o código CH dos chamados, muda também urgência, tipo, time e responsável, e avisa quando não entende um pedido ([Primeiros passos](01-primeiros-passos.md#conectar-uma-ia-mcp)).

## 2026-12-03

- **Barras de rolagem e sombras padronizadas** em todo o Portal: barra fina e discreta, sombras mais leves ([Primeiros passos](01-primeiros-passos.md)).
- **Nova tela de entrada**: puxe a corrente do abajur para acender a luz e entrar. Ela segue a cor do Portal e dá para desligar o som ([Primeiros passos](01-primeiros-passos.md#entrar-no-portal)).

## 2026-12-02

- **Módulos opcionais**: o administrador pode ligar ou desligar a **Copa** e a **Manutenção** em Marca e segurança. Para quem já usava, nada muda: continuam ligados ([Administração](17-administracao.md#módulos)).
- Textos mais gerais no **Painel da liderança**, na importação de planilhas e na integração com o atendimento automático, e instalações novas nascem sem escala, clientes ou gestores preenchidos ([Administração](17-administracao.md)).

## 2026-11-30

- **Visão geral**: a **Daily de segunda** fica separada por time, uma aba para cada (ex.: Suporte e Desenvolvimento), com as respostas e os pendentes só daquele time ([Visão geral](02-visao-geral.md#daily-de-segunda)).
- **Chat**: a janela grande da chamada se encaixa no Portal: fica abaixo da barra do topo e ao lado do menu, e se ajusta quando o menu abre ou quando o painel do chat está aberto ([Chat](09-chat.md#durante-a-chamada)).
- **Chat**: a ligação toca na outra pessoa em um ou dois segundos (antes podia demorar uns 20), mesmo com o Portal numa aba escondida ([Chat](09-chat.md#ligar-para-uma-pessoa-conversa-direta)).
- **Chat**: ao **Mostrar minha tela**, a sua câmera continua aparecendo; a tela fica em destaque e as câmeras ao lado. A janela grande da chamada agora ocupa quase a tela toda ([Chat](09-chat.md#durante-a-chamada)).
- **Chat**: chamadas de voz e vídeo, com **Mostrar minha tela**, para até 6 pessoas. Clique em **Chamada de voz** ou **Chamada de vídeo** no topo da conversa; quem está na conversa vê **Chamada em andamento** e o botão **Entrar** ([Chat](09-chat.md#chamadas-de-voz-e-vídeo)).
- **Chat**: **Fundo das conversas** troca o fundo atrás das mensagens por um fundo pronto ou por uma foto sua ([Chat](09-chat.md#fundo-das-conversas)).
- **Chat**: ligação numa conversa direta agora **toca** para a outra pessoa, em qualquer tela, com **Atender**, **Atender com vídeo** e **Recusar**. Sem resposta em 45 segundos, fica como **Chamada perdida** na conversa e no sino ([Chat](09-chat.md#chamada-perdida)).
- **Chat**: o **Fundo das conversas** agora acompanha você em qualquer computador ou celular ([Chat](09-chat.md#fundo-das-conversas)).
- **Pessoas** e **Usuários**: escolha entre **Cartões** e **Lista** ([Pessoas](11-pessoas.md#como-usar), [Administração](17-administracao.md)).

## 2026-11-27

- **Daily**: agora é só na segunda-feira (**Daily de segunda**), com "o que fiz na semana passada" e "o que vou fazer esta semana". Nos outros dias o cartão não aparece ([Visão geral](02-visao-geral.md#daily-de-segunda)).
- **Entrar no Portal**: por segurança, a senha é pedida de novo ao fechar todas as abas do Portal, fechar o navegador, desligar o computador ou depois de 12 horas sem usar ([Primeiros passos](01-primeiros-passos.md#entrar-no-portal)).
- **Novidades do Portal**: a cada versão nova, aparece uma janela com o que mudou e toda a equipe recebe um aviso no sino ([Primeiros passos](01-primeiros-passos.md#novidades-do-portal)).
- **Conectar uma IA (MCP)**: em **Meu perfil**, crie uma chave e conecte Claude, ChatGPT, Cursor ou outra IA para consultar e fazer coisas no Portal por você, com as suas permissões ([Primeiros passos](01-primeiros-passos.md#conectar-uma-ia-mcp)).
- **Atualização automática**: as telas atualizam só quando muda o que elas mostram e param de consultar depois de 10 minutos sem uso (voltam no primeiro movimento).
- **Reportar problema**: novo lugar para relatar erros e sugestões do Portal, com print e a tela onde aconteceu. Você acompanha a situação e recebe a resposta no sino ([Primeiros passos](01-primeiros-passos.md#reportar-um-problema-no-portal)).
- **Demandas**: a gaveta da demanda ficou mais larga e as propriedades aparecem em linhas (nome à esquerda, valor à direita), mais fáceis de ler ([Demandas](04-demandas.md)).
- **Sino de avisos**: os prazos de demandas deixam de contar no número depois que você abre o sino no dia ([Primeiros passos](01-primeiros-passos.md#sino-de-avisos)).
- **Chat**: no painel ao lado, dá para fechar o chat direto de dentro de uma conversa ([Chat](09-chat.md)).
- **Ajustes de tela**: respostas da daily sem espaços em branco sobrando, caixas de **Quem usa** na licença do tamanho certo e botões do topo todos com a mesma altura.

## 2026-11-26

- **Chat**: as imagens da busca de GIFs (Giphy) voltaram a aparecer, e os GIFs enviados também ([Chat](09-chat.md)).
- **Copa**: cada time tem o próprio estoque. Você vê e mexe só no estoque do seu time, e os administradores escolhem o time em **Estoque do time**. Os itens que já existiam ficaram com o Suporte ([Copa](15-copa.md#um-estoque-por-time)).
- **Entrar no Portal**: espaços sobrando no começo ou no fim da senha (ao colar ou no preenchimento automático) não impedem mais a entrada ([Primeiros passos](01-primeiros-passos.md#entrar-no-portal)).
- **Demandas**: ao pausar uma demanda, o prazo é apagado e ela não conta mais como vencida. As que já estavam pausadas também ficaram sem prazo ([Demandas](04-demandas.md#status-de-uma-demanda)).

## 2026-11-25

- **Clientes**: na ficha, **Mais → Desativar cliente**, **Reativar cliente** e **Excluir cliente** (só para cliente sem nada ligado; com histórico, o Portal oferece desativar) ([Clientes e Incidentes](07-clientes-e-incidentes.md#desativar-ou-excluir-um-cliente-administradores)).
- **Sino de avisos**: painel mais largo; os filtros (Todos, Não lidos, Menções, Demandas e chamados, Chat) aparecem todos, e cada aviso mostra mais texto ([Primeiros passos](01-primeiros-passos.md#sino-de-avisos)).
- **Clientes**: botão **Novo cliente** na própria tela, para administradores; a ficha do cliente novo abre na hora ([Clientes e Incidentes](07-clientes-e-incidentes.md#cadastrar-um-cliente-novo-administradores)).
- Tema escuro: o aviso que aparece no canto da tela depois de salvar (ex.: "Perfil e acesso atualizados.") voltou a ter fundo verde-escuro com letra branca ([Primeiros passos](01-primeiros-passos.md#tema-claro-e-escuro)).
- Tema escuro: as listas que abrem nos campos de escolha (como **Cliente / Projeto** na Nova demanda) agora têm fundo escuro e letra clara, em todas as telas ([Primeiros passos](01-primeiros-passos.md#tema-claro-e-escuro)).
- Nova tela **Ajuda**, no fim do menu: o manual dentro do Portal, com índice de capítulos e busca ([Primeiros passos](01-primeiros-passos.md#ajuda-este-manual-no-portal)).
- Manual de uso do Portal publicado, com um capítulo por módulo e perguntas frequentes ([Índice](README.md)).
- **Meu dia**: o botão **Revisar uma por vez** passa pelas demandas que vencem, com **Concluir** e **Próxima** ([Visão geral e Meu dia](02-visao-geral.md#meu-dia)).
- **Projetos**: na lista, a seta da linha mostra as demandas em aberto do projeto ali mesmo ([Projetos e Sprints](06-projetos-e-sprints.md#a-tela-de-projetos)).
- Botão **+ Criar** no topo, com atalhos para Nova demanda, Abrir chamado, Novo compromisso, Pedir ausência e Pedido da copa. Ele não repete o que a tela aberta já cria ([Primeiros passos](01-primeiros-passos.md#barra-do-topo)).
- Tema escuro: melhor leitura na Escala, no Calendário e no chat; o tema escuro não volta mais para o claro sozinho ao recarregar ([Primeiros passos](01-primeiros-passos.md#tema-claro-e-escuro)).

## 2026-11-24

- Janelas de confirmação próprias do Portal para excluir, cancelar e recusar; algumas pedem o motivo ([Primeiros passos](01-primeiros-passos.md#janelas-de-confirmação)).
- Página **Página não encontrada** para endereços que não existem ([Primeiros passos](01-primeiros-passos.md#página-não-encontrada)).
- Na tela de login, a dica: esqueceu a senha ou o código do aplicativo? Peça para um administrador redefinir ([Primeiros passos](01-primeiros-passos.md#entrar-no-portal)).
- **Demandas**: nova visualização **Semana**, com arrastar para mudar o prazo ([Demandas](04-demandas.md#as-telas-de-demandas)).

## 2026-11-23

- Botão **Importar / Exportar** nas telas de registro: exporta em Excel ou CSV, baixa o modelo e importa com prévia ([Importar e exportar](16-importar-exportar.md)).
- Menu lateral que abre ao passar o mouse, com os submódulos do Estoque ([Primeiros passos](01-primeiros-passos.md#menu-lateral)).
- Chat mais rápido e com o visual do Portal ([Chat](09-chat.md)).

## 2026-11-19

- Troca de semana na escala com aprovação ([Escala](10-escala.md#pedir-troca-de-semana)).
- Pedido de ausência com aprovação do líder ([Pessoas e times](11-pessoas.md#férias-e-ausências)).
- Daily assíncrona na Visão geral; bloqueios avisam o líder ([Visão geral](02-visao-geral.md#daily-de-segunda)).
- Carga do time por dia no Painel da liderança ([Painel](13-painel-da-lideranca.md#visão-geral)).
- O Portal atualiza sozinho quando alguém da equipe muda algo.
