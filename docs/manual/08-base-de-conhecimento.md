# 8. Base de conhecimento

[← Índice](README.md)

## Para que serve

Guardar as soluções que se repetem: o passo a passo que resolveu um problema, para quem atender da próxima vez. Os artigos também aparecem como sugestão quando alguém vai abrir um chamado parecido. Um artigo pode ser um texto escrito por você, uma página da internet lida pelo Portal um PDF ou um arquivo Markdown (.md).

## Procurar uma solução

1. Abra **Base de conhecimento** no menu.
2. Descreva o problema na busca, do jeito que o cliente fala (ex.: "boleto não aparece").
3. Se quiser, filtre por **cliente**, **time**, **categoria** ou **tipo** (texto, link, PDF ou Markdown).
4. Clique no artigo para ler. Na leitura aparecem a origem, a categoria, quem é o responsável, as datas, a situação (**Pronto**, **Processando** ou **Não processado**) e a versão.

## Escrever um artigo

1. Clique em **Novo artigo**.
2. **Título**: o problema, como o cliente descreve (ex.: "Boleto não aparece no site do cliente").
3. **Cliente** (opcional): deixe **Vale para todos** se a solução serve para qualquer cliente.
4. **Time** (opcional).
5. **Etiquetas**, separadas por vírgula (ex.: "boleto, financeiro, remessa").
6. **Categoria** e **Descrição curta** (opcionais).
7. **Quem pode ler**: **Toda a equipe** ou **Só os times escolhidos** (marque os times). Quem criou o artigo e os administradores sempre leem.
8. **Solução**. Um formato que funciona bem:

   ```
   Sintoma: ...
   Causa: ...
   Como resolver:
   1. ...
   2. ...
   ```

9. Salve.

## Adicionar um link

O Portal lê o texto de uma página pública da internet e guarda como artigo.

1. Clique em **Adicionar link**.
2. Cole o **endereço da página** (começando com `https://`). O título é opcional: sem ele, o Portal usa o da página.
3. Preencha categoria, etiquetas, descrição, cliente, time e **Quem pode ler**, se quiser.
4. Clique em **Adicionar e ler**.

Se a leitura der certo, o artigo fica **Pronto**, com o texto da página e o endereço de origem. Se não der, ele fica **Não processado** e mostra o motivo.

O que o Portal **não** lê, e não tenta contornar:

- Páginas que pedem login ou bloqueiam a leitura automática. Copie o texto e cadastre como artigo.
- Endereços internos ou privados (como `localhost` ou redes da empresa) e endereços com usuário e senha.
- Páginas que só montam o conteúdo no navegador e não têm texto na origem.
- Arquivos como PDF por endereço: para PDF, use **Enviar PDF** (próxima seção).

O texto é lido uma vez, no momento em que você adiciona. Para pegar a versão mais nova da página, abra o artigo e clique em **Atualizar pela página**. Cada mudança de texto guarda a versão anterior.

## Enviar um PDF

1. Clique em **Enviar arquivo**.
2. Escolha o arquivo PDF (até 10 MB, no máximo 300 páginas).
3. Preencha título (sem ele, vale o nome do arquivo), categoria, etiquetas, descrição, cliente, time e **Quem pode ler**, se quiser.
4. Clique em **Enviar e ler**. O texto é lido no seu computador, página por página, e depois o arquivo e o texto são guardados.

No artigo, o PDF aparece desenhado na própria tela, página por página (aba **PDF**); a aba **Texto** mostra só o texto lido, separado por página. **Ir para a página** pula para a página escolhida. **Abrir PDF** mostra o arquivo em outra aba, **Baixar** salva uma cópia e **Trocar PDF** envia uma versão nova (a anterior fica em **Ver versões anteriores**).

O que o Portal **não** faz com PDF:

- PDF com senha: remova a senha antes de enviar.
- PDF só de imagem (digitalizado): o arquivo é guardado, aparece na aba **PDF** e dá para baixar, mas o artigo fica **Não processado**, porque o Portal ainda não lê imagens. A busca e a IA não enxergam esse texto.
- Arquivos que não são PDF de verdade (o Portal confere o conteúdo, não só o nome) ou acima do limite são recusados.
- Os links e PDFs não saem na planilha de **Importar / Exportar**; só os artigos de texto.

**Atalho pelo chamado:** em um chamado resolvido, o botão **Salvar solução na base** abre um artigo novo já preenchido com o que resolveu.

## Enviar um arquivo Markdown

Um arquivo `.md` (ou `.markdown`) vira um artigo de texto.

1. Clique em **Enviar arquivo** e escolha o arquivo (até 300 KB, em UTF-8).
2. Preencha os campos opcionais, como no PDF. Sem título, o Portal usa o `title:` do começo do arquivo, o primeiro título (`# ...`) ou o nome do arquivo.
3. Clique em **Enviar**.

O artigo aparece formatado: títulos, listas, tabelas, citações, código, negrito e links `https://`. Itálico, imagens e HTML não são interpretados: o texto aparece como foi escrito, e nada é executado. O arquivo em si não é guardado, só o texto; para mudar, use **Editar artigo** (como em qualquer artigo de texto) ou **Trocar arquivo .md**, que guarda a versão anterior. Arquivos binários, em outra codificação ou acima do limite são recusados.

## Editar e excluir

No artigo, use **Editar artigo** ou **Excluir artigo**. Só quem criou o artigo ou um administrador muda **Quem pode ler**.

## Versões

A cada mudança no título ou no texto, o Portal guarda a versão anterior (as últimas 20). Em um artigo com mais de uma versão, clique em **Ver versões anteriores** e em **Voltar a esta** para restaurar. O texto de antes da volta também fica guardado.

## Perguntar à base (IA)

O botão **Perguntar à base** só aparece quando um administrador liga o recurso (veja [Administração](17-administracao.md#perguntar-à-base-ia)). Ele responde dúvidas em linguagem comum, usando só os artigos que **você** pode ler.

1. Clique em **Perguntar à base**.
2. Escreva a dúvida, por exemplo: "como emito a segunda via de um boleto?". Use até 500 letras.
3. Clique em **Perguntar**.
4. Leia a **Resposta**. Em **Fontes**, cada número da resposta (como [1]) aponta para um artigo e, quando dá, para a página do PDF ou a seção do texto. Clique no nome do artigo para abri-lo.

Como funciona, em palavras simples:

- O Portal procura na base os trechos mais parecidos com a pergunta e envia só esses trechos à Anthropic, a empresa da IA. Não escreva senhas nem dados de clientes na pergunta.
- Se nada na base se parece com a pergunta, o Portal avisa que não encontrou e não envia nada à IA.
- A resposta é da IA e pode errar. Confira nas fontes antes de repassar a um cliente. Se a resposta não trouxer fonte, confira na base.
- PDF digitalizado (só imagem) não entra, porque o Portal ainda não lê imagens.
- Cada pergunta consome créditos da conta da empresa e há um limite de usos por hora para cada pessoa.
- A pergunta fica registrada na **Auditoria**, com o que foi perguntado e quantos trechos foram usados.

## Base para o atendimento automático

Se o administrador ligou o agente de atendimento automático (veja [Administração](17-administracao.md#integrações)), ele só lê os artigos com a etiqueta escolhida na configuração **e** que estão com **Toda a equipe** em **Quem pode ler**. O resto da base continua interno.

## Quem pode

| Ação | Administrador | Membro | Somente leitura |
| --- | --- | --- | --- |
| Ler e buscar artigos | Sim | Sim | Sim |
| Escrever e editar artigos | Sim | Sim | Não |
| Adicionar e atualizar links | Sim | Sim | Não |
| Enviar e trocar PDF ou Markdown | Sim | Sim | Não |
| Perguntar à base (quando ligado) | Sim | Sim | Sim |
| Abrir e baixar o PDF | Quem pode ler o artigo | Quem pode ler o artigo | Quem pode ler o artigo |
| Excluir artigos | Qualquer um | Só os que escreveu | Não |
| Mudar quem pode ler | Qualquer artigo | Só os que escreveu | Não |
| Ver artigo restrito a times | Sempre | Se for de um time escolhido ou se escreveu | Se for de um time escolhido |
