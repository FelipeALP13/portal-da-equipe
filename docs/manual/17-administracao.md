# 17. Administração

[← Índice](README.md)

Este capítulo é para **administradores**. Tudo fica em **Administração**, no menu, que só aparece para administradores.

A **Administração** tem um menu próprio:

| Grupo | Seção | Para quê |
| --- | --- | --- |
| Geral | **Visão geral** | Números do Portal, o que precisa de atenção e a atividade recente |
| Pessoas | **Usuários** | Criar, editar, ativar e desconectar (a mesma tela de **Pessoas → Acessos**) |
| Pessoas | **Times** | Criar e editar times, integrantes e líderes |
| Pessoas | **Perfis e permissões** | O que cada perfil pode fazer e quem tem ajuste próprio |
| Sistema | **Marca** | Nome, logo e cor |
| Sistema | **Módulos** | Ligar e desligar Copa, Manutenção e Planejamento Anual |
| Sistema | **Chamados** | Prazos de SLA e tipos de chamado |
| Sistema | **Integrações** | Jira, agente de atendimento (N1) e assistente de IA |
| Segurança e dados | **Auditoria** | Histórico de ações |
| Segurança e dados | **Dados e cópias** | Cópia de segurança, exportação e Power BI |

## Visão geral da Administração

Mostra usuários, times, quem entrou nos últimos 7 e 30 dias, sessões abertas e demandas e chamados. Em **Precisa de atenção** aparecem, quando houver: conta do Jira com erro, cópia de segurança atrasada, administrador sem verificação em duas etapas, só um administrador, time sem líder, pessoa sem time e tentativas de login com falha. **Ver** leva à seção certa.

## Usuários e permissões

Cada pessoa entra com a própria conta, e tudo o que ela faz fica registrado no nome dela. Abra **Administração → Usuários**, ou **Pessoas** no menu:

- na aba **Acessos**, você vê todos os usuários, inclusive os desativados, com perfil, status e ações. A busca e o filtro de time valem ali também;
- na aba **Pessoas**, cada cartão tem o botão de chave, que abre o login, a senha e as permissões daquela pessoa;
- **Adicionar membro** fica nas duas abas.

**Lista** mostra os usuários numa tabela e **Cartões** mostra um cartão por pessoa, com as mesmas opções. **O que cada perfil pode fazer**, acima da lista, resume os três perfis.

### Cadastrar um usuário

1. Abra **Pessoas** e clique em **Adicionar membro**.
2. Na aba **Geral**, preencha **Nome**, **Usuário de acesso** (ex.: "ana"), **E-mail** (ex.: ana@empresa.com) e a **senha inicial** (8 ou mais caracteres, com letras e números).
3. Escolha o **Perfil base**: **Administrador**, **Membro** ou **Somente leitura** (veja [Perfis de acesso](README.md#perfis-de-acesso)).
4. Deixe o **Status** como **Ativo**.
5. Se quiser, ajuste as **Permissões individuais** (veja abaixo).
6. Salve e passe o usuário e a senha inicial para a pessoa. Ela já aparece em **Pessoas**. Ela pode trocar a senha em **Meu perfil**.

A senha é guardada como um código seguro e não pode ser vista depois de salva, nem pelo administrador.

### Permissões individuais

Na aba **Permissões** de cada pessoa, ligue ou desligue:

| Permissão | O que libera | Padrão do Membro | Padrão do Somente leitura |
| --- | --- | --- | --- |
| Gerenciar itens | Cadastrar, editar e excluir produtos da copa; decidir pedidos da copa | Não | Não |
| Registrar compras | Adicionar unidades ao estoque; usar "Fazer compras" | Sim | Não |
| Abrir produtos | Mover unidades fechadas para em uso | Sim | Não |
| Lançar consumo | Baixar quantidades já abertas | Sim | Não |
| Ajustar saldo | Corrigir a contagem física | Não | Não |
| Ver planejamento | Consultar duração e previsão de compras | Sim | Sim |
| Ver histórico | Consultar as movimentações e os relatórios da copa | Sim | Sim |
| Editar escala | Alterar equipes e semanas de atendimento; aprovar trocas | Não | Não |
| Cuidar da manutenção | Atender os pedidos de manutenção do escritório | Não | Não |

Administradores sempre têm acesso completo. As permissões são conferidas de novo pelo servidor em cada operação.

### Outras ações na lista de usuários

- **Permissão**: troque o perfil direto na linha da pessoa.
- **Status**: **Desativado** bloqueia o acesso sem apagar o histórico da pessoa. Reative quando quiser.
- **Editar acesso** (o lápis na aba **Acessos**, ou a chave no cartão da pessoa): muda os dados e **redefine a senha** de quem esqueceu.
- **Desconectar de todos os aparelhos**: encerra todas as sessões da pessoa (ex.: celular perdido).
- **Desligar a verificação em duas etapas**: para quem perdeu o celular e os códigos de recuperação. A pessoa entra só com a senha e pode ligar de novo.
- **Excluir membro**: apaga o usuário. Prefira **Desativado** se a pessoa só saiu da empresa.

## Marca e módulos

### Marca do Portal

Em **Administração → Marca**, você muda a identidade do Portal. Nada muda para a equipe antes de **Publicar**.

1. **Identidade**: **Nome do sistema**, **Nome curto** (ícone na tela inicial do celular), **Frase embaixo do nome** e **Cor principal**. Com cor clara, o texto dos botões fica escuro para continuar legível.
2. **Logos e ícones**: **Logo principal**, **Logo para fundo escuro** (tema escuro e tela de entrada) e **Ícone da aba do navegador**. PNG, JPG ou WebP, até 1 MB.
3. **Textos e suporte** (opcionais): nome comercial, descrição, e-mail, telefone e página de suporte, site, texto de rodapé e "Feito com Portal da Equipe". Suporte, links e rodapé aparecem na tela de entrada e na **Ajuda**.
4. **Cores e temas** (opcionais): fundo e cartões do tema claro e do escuro, e as cores de sucesso, alerta e erro. Cor que deixaria o texto difícil de ler é recusada, com a explicação.
5. **Letras e cantos**: fonte do texto, fonte dos títulos e cantos **Retos**, **Padrão** ou **Bem arredondados**.
6. **Tela de entrada**: título, destaque, mensagem, aviso, cor da luz e do botão, cor ou imagem de fundo, **Mostrar o abajur** e **Título com letra serifada**. A prévia ao lado muda enquanto você escreve.
7. Confira as prévias e clique em **Publicar**. **Guardar rascunho** deixa para depois; **Descartar** joga fora o que não foi publicado.

**Versões publicadas** guarda as 10 últimas, com quem publicou e quando. **Restaurar** coloca a versão no rascunho, para conferir antes de publicar. **Voltar ao padrão do Portal** também passa pelo rascunho.

### Módulos

Em **Administração → Módulos**, o administrador liga ou desliga as partes opcionais do Portal: **Copa: estoque e compras**, **Manutenção do escritório** e [**Planejamento Anual**](19-planejamento-anual.md).

- Desligado, o módulo some do menu, da Visão geral, do **+ Criar** e da busca, para toda a equipe.
- Nada é apagado: ao ligar de novo, os dados voltam como estavam.
- Quem já está com o Portal aberto vê a mudança ao recarregar a página.
- Numa instalação nova os três vêm desligados. Em quem já usava o Portal, Copa e Manutenção continuam ligados e o Planejamento Anual nasce desligado.

### Cópia de segurança

Em **Administração → Dados e cópias**, o botão da **Cópia de segurança** gera um arquivo Excel com todos os dados do Portal, uma aba por tabela. Ficam de fora: senhas, chaves e sessões de login, as senhas dos sistemas dos clientes, as conversas do chat, a nota privada do 1:1 e o registro de quem já avaliou quem. Recomendado uma vez por semana.

### Histórico de ações

Em **Administração → Auditoria**, mostra quem fez o quê no Portal: **Quando**, **Quem**, **O que fez** e **Detalhes**. Ações sensíveis (permissões, exclusões, senhas, Jira) ficam destacadas. Pelo Portal, ninguém edita nem apaga o histórico.

- **Clique numa linha** para ver o resultado, o registro afetado, a origem (aparelho e endereço IP), o identificador da ação e, quando houve mudança, o valor **Antes** e **Depois**.
- Antes e depois ficam guardados para usuários, times, marca, módulos e contas do Jira. Senhas e chaves nunca entram.
- Filtre por período (**De** e **Até**), **Área**, **Resultado** (**Negados ou com falha** mostra logins errados e tentativas sem permissão) e pela busca (quem, detalhe, valor, IP ou identificador).
- A lista mostra 50 ações por página; use **Anterior** e **Próxima**.
- **Exportar Excel** baixa o que está filtrado, até 2.000 linhas.

> Ações de antes desta versão não têm antes e depois, origem nem identificador. A mesma tentativa sem permissão, repetida em menos de 5 minutos, aparece uma vez só.

### Exportar dados e Power BI

- **Exportar dados**: escolha **O que exportar**, o período e o formato (**Excel** ou **CSV**).
- **Power BI e Excel conectados**: crie uma **Nova chave de leitura**. Copie a chave na hora (ela não aparece de novo). No Power BI, use **Obter dados → Web → Avançado**, cole o endereço do conjunto (**Copiar endereço**) e, em cabeçalhos, informe `Authorization` com `Bearer` + a chave. A chave só lê; não altera nada no Portal. Use **Revogar** para desligar uma chave.

### Integrações

**Agente de atendimento automático (N1)**: uma chave para o agente buscar respostas na Base de conhecimento e abrir chamados no Portal.

1. Clique em **Nova chave**.
2. Dê um **Nome**, escolha o **Time que recebe os chamados** e a **Etiqueta dos artigos liberados** (o agente só lê artigos com essa etiqueta; o resto da base continua interno).
3. Clique em **Criar chave** e copie na hora (ela não aparece de novo).
4. Cole no seu sistema de atendimento, na configuração do agente (campo "Chave do Portal").

**Revogar** desliga a chave.

### Assistente de chamados (IA)

Liga o resumo de chamados longos e a sugestão de resposta (veja [Chamados](05-chamados.md#assistente-de-chamados-ia)). Cole a chave da conta da Anthropic, escolha o **Modelo** e clique em **Salvar chave**. A chave fica criptografada e nunca volta para a tela. Cada uso consome créditos da conta. **Remover** desliga o assistente.

### Perguntar à base (IA)

Fica na mesma área do assistente de chamados e usa a mesma chave. Vem **desligado**. Para ligar, cadastre a chave, clique em **Ligar** e confirme. A partir daí aparece o botão **Perguntar à base** na [Base de conhecimento](08-base-de-conhecimento.md#perguntar-à-base-ia) para todos que entram no Portal, inclusive quem só visualiza. Cada pergunta envia trechos dos artigos à Anthropic e gasta créditos. Clique em **Desligar** para parar. Ligar e desligar ficam na **Auditoria**.

## Prazos dos chamados

Em **Administração → Chamados**, informe as horas de **Primeira resposta** e de **Solução** de cada urgência (de 1 a 2.160 horas; a solução não pode ser menor que a resposta) e clique em **Salvar prazos**. **Voltar ao padrão** preenche os valores originais.

A mudança vale para os chamados criados dali em diante e para os que mudarem de urgência. Os que já existem não mudam, e os relatórios passados continuam iguais. Quem mudou, antes e depois ficam na **Auditoria**.

## Tipos de chamado

Também em **Administração → Chamados**: mude o nome de um tipo, clique em **Novo tipo** para criar outro ou desmarque **Ativo** para tirar de uso, e clique em **Salvar tipos**.

- Tipo desativado some dos chamados novos e continua nos antigos. Nenhum tipo é excluído.
- **Bug**, **Dúvida**, **Melhoria**, **Acesso** e **Outro** podem ser renomeados; **Dúvida** (ou o nome que você der) não pode ser desativado, porque é usado quando ninguém informa o tipo.
- Chamados do Jira continuam classificados só nesses cinco.

## Jira

Fica em **Administração → Integrações → Gerenciar contas**, ou em **Chamados → menu ⋯ → Contas do Jira**. A tela de **Integrações** mostra a situação de cada conta: última busca e último erro.

1. Entre no Jira com o usuário que vai ler os chamados (pode ser só de leitura).
2. Em **id.atlassian.com → Segurança → Tokens de API**, crie uma chave.
3. No Portal, clique em **Adicionar conta do Jira** e informe **Nome**, **Endereço do Jira** (ex.: https://suaempresa.atlassian.net), **E-mail do usuário**, **Chave de API** e a **Fila no Portal** (Suporte, por padrão).
4. Salve. O Portal testa a conexão; a chave fica guardada no servidor e não aparece mais.
5. Marque os projetos do Jira que devem virar chamados (**Trazer**) e escolha o **Cliente no Portal** de cada um (ou **Usar o nome do projeto**).

Repita para cada conta. **Buscar chamados desta conta** traz na hora; **Editar conta** e **Remover conta** mantêm a lista.

## Busca de GIFs no chat

No chat, botão **GIF**: se ainda não há chave, o administrador vê o campo **Chave do Giphy**. Crie uma chave gratuita em developers.giphy.com (botão "Create an API Key", tipo API), cole e salve. A chave fica criptografada. O termo buscado é enviado ao Giphy.

## Quem pode

Tudo deste capítulo é só para **administradores**.
