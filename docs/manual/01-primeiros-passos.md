# 1. Primeiros passos

[← Índice](README.md)

## Entrar no Portal

1. Abra o endereço do Portal no navegador (computador ou celular). A tela de entrada aparece com a luz apagada. O administrador pode mudar os textos e as cores dela, ou tirar o abajur; sem abajur, o formulário já aparece.
2. **Puxe a corrente** do abajur (arraste para baixo, clique nela ou, pelo teclado, selecione-a e aperte Enter). A luz acende e o formulário aparece.
3. Digite o **Usuário** e a **Senha** que o administrador cadastrou para você.
4. Clique em **Entrar**.

No canto de cima você liga ou desliga o **som** do interruptor; a escolha vale só no navegador em que você está. A tela usa a cor configurada em **Marca**.

O **Usuário** não diferencia maiúsculas de minúsculas. Espaços sobrando no começo ou no fim do usuário e da senha (comuns ao colar) são ignorados.

Se a sua conta tiver a verificação em duas etapas ligada, o Portal pede em seguida o **código do aplicativo autenticador** (veja abaixo).

**Esqueceu a senha ou perdeu o celular?** Não existe "esqueci a senha" por e-mail. Peça para um administrador redefinir a sua senha (ou desligar a verificação em duas etapas) em **Pessoas → Acessos**.

Por segurança, o Portal pede a senha de novo quando você:

- fecha todas as abas do Portal e abre de novo;
- fecha o navegador ou desliga o computador;
- fica **12 horas sem usar** (por exemplo, de um dia para o outro).

Recarregar a página (**F5**) ou abrir o Portal numa segunda aba, com a primeira ainda aberta, não pede a senha.

### Primeiro acesso de todos (instalação)

Na primeiríssima vez que o Portal é aberto, ainda sem nenhum usuário, a tela mostra **Criar administrador**. Quem instala preenche nome, e-mail, o **código de instalação** (combinado com quem hospeda o Portal), usuário e senha. Depois disso essa tela não aparece mais.

## Verificação em duas etapas

Com ela ligada, além da senha o Portal pede um código de 6 números que muda a cada 30 segundos no seu celular. Mesmo que alguém descubra a sua senha, não entra.

**Para ligar:**

1. Clique na sua foto, no topo, e em **Meu perfil**.
2. Em **Segurança**, em **Verificação em duas etapas**, clique em **Ligar a verificação em duas etapas**.
3. Instale um aplicativo autenticador no celular (Google Authenticator, Microsoft Authenticator ou outro).
4. No aplicativo, toque em "adicionar" e leia o QR code. Se não conseguir, digite a chave que aparece embaixo dele.
5. Digite o código de 6 números do aplicativo e clique em **Ligar**.
6. O Portal mostra os **códigos de recuperação**. Guarde-os em lugar seguro, fora do celular. Cada um serve uma vez para entrar se você perder o celular. Eles não aparecem de novo. Clique em **Já guardei**.

**Para desligar:** em **Meu perfil → Segurança**, clique em **Desligar a verificação**, digite um código do aplicativo e confirme.

## Meu perfil

Clique na sua foto no topo, ou no seu nome no fim do menu lateral (ou busque "Meu perfil" com **Ctrl+K**). A janela mostra, ao lado, a sua foto, o seu cargo, o seu nível de acesso e os seus times (quem inclui você num time é o administrador). Escolha a seção:

- **Meus dados**: **foto ou ícone**, nome, usuário, e-mail, cargo e telefone.
- **Segurança**: **Alterar senha** (preencha a atual e a nova, com 8 ou mais caracteres, letras e números; deixe vazio para manter), **verificação em duas etapas** e **aparelhos conectados** (**Sair de todos**).
- **Aparência e avisos**: tema claro, escuro ou automático, **avisos no celular** e **Ver o tour**.
- **Conectar uma IA**: as suas chaves pessoais.
- **Minha atividade**: o seu último ano num mapa de calor.

**Salvar perfil** grava os dados, a foto e a senha. Tema, avisos, verificação em duas etapas, aparelhos e chaves de IA valem na hora.

## Tema claro e escuro

Em **Meu perfil → Aparência e avisos**, escolha **Claro**, **Escuro** ou **Automático** (segue o modo do computador ou do celular). A escolha vale para o navegador em que você está.

## Conectar uma IA (MCP)

Você pode conectar uma IA (Claude, ChatGPT, Cursor ou outra que aceite MCP) ao Portal e pedir em português: "quais demandas minhas vencem esta semana?", "abre um chamado para o Desenvolvimento sobre...", "comenta na DEM-120 que...". A IA age **como você**: só vê e faz o que você já pode fazer no Portal, e tudo passa pelas mesmas regras e avisos.

1. Abra **Meu perfil** e escolha **Conectar uma IA**.
2. Dê um nome à chave (ex.: "Claude no notebook") e clique em **Criar chave**.
3. **Copie a chave na hora**: ela aparece uma vez só. Não compartilhe: quem tiver a chave age como você.
4. Em **Como conectar**, copie o comando (Claude Code) ou a configuração (Claude Desktop, Cursor e outros) e cole na sua IA.

O que a IA consegue fazer: ver, criar, comentar e mudar demandas; ver, abrir, comentar e mudar chamados; ver e anotar na agenda; ver os avisos do sino; ver o estoque da Copa do seu time e registrar compra, abertura ou consumo; reportar um problema no Portal. Peça para ela confirmar com você antes de alterar algo.

**Demanda** é uma tarefa de trabalho; **chamado** é um pedido feito a um time. A IA trata os dois separadamente.

- Em **demandas**, ela define título, descrição, status, prioridade, prazo, responsáveis, apoio, time, cliente (só clientes ativos) e categoria, ao criar e depois. Se você não indicar responsável, a demanda fica com você; se pedir "sem responsável", fica sem ninguém. Ao trocar os responsáveis ou o apoio, a lista inteira é substituída.
- Em **chamados**, ela define time, tipo, urgência, título, descrição e cliente. O chamado nasce **sem responsável** e quem atende assume (é a regra do Portal). Se você pedir um responsável, a IA atribui logo depois de abrir, mas só consegue se você for administrador ou integrante do time do chamado. Se o chamado abrir e a atribuição falhar, ela avisa que ele ficou sem responsável e orienta a atribuir depois. Se o mesmo pedido for repetido em até 10 minutos, a IA reaproveita o chamado enquanto ele está **Aberto**, **Em atendimento** ou **Aguardando** e tem exatamente os mesmos dados (solicitante, time, título, descrição, tipo, urgência e cliente). Ela nunca troca o responsável de outra pessoa nem altera um chamado que já está em andamento; se o primeiro foi resolvido ou cancelado, abre um novo e avisa. Dois pedidos iguais feitos **exatamente ao mesmo tempo** também não abrem dois chamados: o Portal registra só um e a segunda resposta mostra o mesmo chamado. Isso vale só para pedidos feitos pela IA; um chamado aberto à mão na tela não é reconhecido como repetido.
- Para acertar nomes, a IA consulta a lista de pessoas ativas, times, tipos e categorias. Nome repetido, que não existe ou de pessoa inativa não é adivinhado: ela avisa e pergunta.

Cada chave vale por um ano. Na lista aparece quando ela foi usada pela última vez; **Revogar** corta o acesso na hora. Ao criar uma chave, você recebe um aviso no sino: se não foi você, revogue.

## Aparelhos conectados

Em **Meu perfil → Segurança → Aparelhos conectados** aparece cada computador ou celular em que você está logado. Esqueceu o Portal aberto em outro computador? Encerre a sessão dele ali, ou use **Sair de todos**.

## Avisos no celular

Em **Meu perfil → Aparência e avisos → Avisos no celular**, clique em **Ligar neste aparelho** e aceite a permissão do navegador. A partir daí os avisos do sino (chamado novo, menção, lembrete...) chegam como notificação mesmo com o Portal fechado. Use **Enviar um teste** para conferir e **Desligar neste aparelho** para parar.

> Alguns navegadores (como o Brave) bloqueiam esse tipo de aviso por padrão. Se der erro, o Portal explica o que ajustar.

## Instalar como aplicativo

No celular ou no computador, o navegador oferece **Instalar** ou **Adicionar à tela inicial**. O Portal passa a abrir como um aplicativo, com ícone próprio.

## Conhecendo a tela

### Menu lateral

O menu fica à esquerda, aberto, com os nomes. **Recolher menu**, embaixo, deixa só os ícones; com ele recolhido, o nome de cada item aparece ao passar o mouse. Ele é dividido em grupos:

- **No topo**: Visão geral, Agenda e Chat.
- **Trabalho**: Demandas, Chamados, Projetos e sprints, Clientes, Sistemas e Base de conhecimento.
- **Equipe**: Escala, Avaliações e metas, Pessoas, Painel e Manutenção.
- **Copa**: Estoque (Itens e saldos, Pedidos da equipe, Planejamento, Relatórios e Histórico).
- **Administração** (só administradores): marca, módulos e cópia de segurança. Os usuários ficam em **Pessoas → Acessos**.
- **Ajuda**: este manual, dentro do Portal (veja abaixo).

Algumas telas ficam juntas, com abas no topo:

- **Agenda**: Minha agenda e Calendário da equipe.
- **Projetos e sprints**: Projetos e Sprints e retros.
- **Ajuda**: Manual e Reportar problema.

Números ao lado dos itens mostram o que espera por você (demandas em aberto, chamados na fila do seu time, mensagens não lidas). Em vermelho, há algo atrasado ou uma conversa direta.

No celular, uma barra embaixo tem **Início**, **Demandas**, **Chamados**, **Chat** e **Menu**. **Menu** abre todo o resto.

### Barra do topo

- **Importar / Exportar**: aparece nas telas que têm planilha (veja [Importar e exportar](16-importar-exportar.md)).
- **Cronômetro**: se você tiver um cronômetro rodando numa demanda, ele aparece aqui; clique para abrir a demanda.
- **+ Criar**: atalhos para criar Nova demanda, Abrir chamado, Novo compromisso, Pedir ausência e Pedido da copa. Ele não repete o que a tela aberta já cria.
- **Buscar em tudo** (**Ctrl+K**).
- **Chat**: abre o chat num painel ao lado, sem sair da tela.
- **Sino de avisos**.
- A sua foto: abre **Meu perfil**, o tema (**Claro**, **Escuro** ou **Do aparelho**), **Ajuda** e **Sair do sistema**. Embaixo do seu nome aparece o perfil de acesso (Administrador, Membro ou Somente leitura).

### Buscar em tudo (Ctrl+K)

Aperte **Ctrl+K** (ou clique na lupa) e digite pelo menos 2 letras. A busca encontra demandas, chamados, projetos, artigos, pessoas e mais. Dá para buscar pelo código: **DEM-12**, **CH-3**, **PRJ-5** ou a chave do Jira.

A mesma caixa faz ações rápidas: digite "nova demanda", "escala", "meu perfil", "tour" e aperte **Enter**.

### Sino de avisos

O sino mostra os avisos para você: demandas e chamados (atribuições, comentários, menções, chamados novos para o seu time), compromissos da agenda, chat, ausências, mural e outros.

- Filtre por **Todos**, **Não lidos**, **Menções**, **Demandas e chamados**, **Chat**, **Prazos** e **Atividade**.
- Clique num aviso para abrir o item.
- **Marcar todas como lidas** limpa a contagem.
- As demandas que vencem hoje, amanhã ou já venceram aparecem no topo da lista e contam no número do sino até você abrir o sino naquele dia. Depois continuam na lista, mas não contam mais; no dia seguinte voltam a contar.
- **Receber avisos também com o Portal minimizado** liga o aviso do sistema operacional enquanto o Portal está aberto em segundo plano.

### Novidades do Portal

Quando sai uma versão nova com mudanças, todo mundo fica sabendo:

- Ao abrir o Portal, aparece a janela **Novidades do Portal** com o que mudou desde a sua última visita. Clique em **Entendi** para fechar (ela não aparece de novo para as mesmas novidades) ou em **Ver todas na Ajuda** para ler o histórico completo.
- Toda a equipe recebe também um aviso no sino (e no celular, para quem ligou os avisos). Clicar no aviso abre a janela de novidades de novo.

O histórico completo fica em **Ajuda → Novidades**.

### Reportar um problema no Portal

Achou um erro ou tem uma ideia para o Portal? Conte por aqui, em vez de mandar no chat: fica registrado e você acompanha.

1. Abra **Ajuda** no menu e escolha a aba **Reportar problema**. Também dá pelo **+ Criar → Reportar problema no Portal** ou pela busca (**Ctrl + K**).
2. Clique em **Reportar problema** e escolha **Erro ou algo estranho** ou **Sugestão de melhoria**.
3. Preencha **O que aconteceu?** (ou **Qual a ideia?**) e, se quiser, os **Detalhes**: o que você fez antes, o que esperava e o que apareceu.
4. Se ajudar, clique em **Anexar prints** (dá para escolher várias imagens de uma vez), cole com **Ctrl + V** ou arraste para a janela. Para juntar outras, clique em **Adicionar mais**; o **X** em cada miniatura tira a imagem antes do envio. Vale PNG, JPG, GIF ou WebP, até 5 imagens por relato, 8 MB cada e 20 MB no total (fotos muito grandes são reduzidas antes de ir).
5. Clique em **Enviar**. O Portal guarda junto a tela em que você estava.

Se algum print não for enviado, o relato já fica registrado e a janela continua aberta com o que faltou: clique em **Tentar de novo** ou em **Concluir assim mesmo**.

No relato, clique numa miniatura para ver a imagem maior. Só quem relatou e os administradores abrem os prints.

Os administradores recebem o aviso no sino. Quando eles mudam a situação (**Recebido**, **Em correção**, **Resolvido** ou **Não será feito**) ou respondem, você recebe o aviso. Seus relatos ficam em **Abertos** e, depois de decididos, em **Resolvidos e encerrados**. Enquanto ainda está **Recebido**, você pode **Tirar** o relato.

### Janelas de confirmação

Ações que não têm volta (excluir, cancelar, recusar) abrem uma janela pedindo confirmação. Algumas pedem também um **Motivo**. Leia antes de confirmar.

### Tour do Portal

Na primeira entrada, um tour curto mostra onde fica cada coisa: menu, demandas, chamados, busca, chat, avisos e perfil. Para ver de novo: **Meu perfil → Aparência e avisos → Ver o tour**, ou busque "tour" no **Ctrl+K**.

### Ajuda (este manual no Portal)

Clique em **Ajuda**, no fim do menu lateral (ou busque "ajuda" no **Ctrl+K**). A tela mostra este manual:

- à esquerda, os capítulos; clique para abrir;
- **Buscar no manual**: digite pelo menos 2 letras (ex.: "lançar horas", "senha") e clique no resultado para ir direto à seção;
- os links dentro do texto levam ao capítulo e à seção citados.

A Ajuda mostra sempre o manual da versão do Portal que está no ar.

### Página não encontrada

Se você abrir um endereço que não existe, o Portal mostra **Página não encontrada** com o botão **Voltar para o Portal**.

## Quem pode

| Ação | Administrador | Membro | Somente leitura |
| --- | --- | --- | --- |
| Entrar, mudar a própria senha, foto, tema e avisos | Sim | Sim | Sim |
| Ler a Ajuda | Sim | Sim | Sim |
| Reportar problema e acompanhar os próprios relatos | Sim | Sim | Sim |
| Conectar uma IA (MCP) com chave pessoal (a IA tem as mesmas permissões da pessoa) | Sim | Sim | Sim |
| Ver todos os relatos, mudar a situação e responder | Sim | Não | Não |
| Ligar e desligar a própria verificação em duas etapas | Sim | Sim | Sim |
| Usar o botão "+ Criar" | Sim | Sim | Não |
| Redefinir a senha ou a verificação de outra pessoa | Sim | Não | Não |
