# Portal da Equipe: regras do projeto

Visão técnica do projeto (como rodar, publicar, migrações, segurança e sistema visual): veja o `README.md`.

## Manual de uso (`docs/manual/`)

O manual em `docs/manual/` explica o Portal para quem usa, sem termos de programação. Ele tem um capítulo por módulo (índice em `docs/manual/README.md`), perguntas frequentes e o changelog `docs/manual/novidades.md`.

A tela **Ajuda** do Portal (`app/help-view.tsx`, leitura em `app/manual-markdown.ts`) mostra esses mesmos arquivos, embutidos no build: o que estiver em `docs/manual/` é o que a equipe lê na versão publicada. Ela entende só o Markdown simples do manual (títulos, parágrafos, listas com um nível dentro, tabelas, citações, blocos de código, negrito, `código` e links). O teste `tests/manual-markdown.test.ts` falha se algum link entre capítulos apontar para arquivo ou seção que não existe.

**Regra: toda mudança que altera tela, fluxo ou permissão atualiza o manual no mesmo commit.**

Isso inclui: tela, aba, botão ou campo novo, renomeado ou removido; mudança no passo a passo de uma ação; mudança em quem pode fazer o quê (perfil Administrador/Membro/Somente leitura, líder de time ou permissão individual); importação/exportação; avisos do sino.

Como fazer:

1. Ache o capítulo do módulo no índice (`docs/manual/README.md`) e atualize a seção certa: "Para que serve", o passo a passo e a tabela **Quem pode**. Use os nomes exatos dos botões e menus como aparecem na tela.
2. Módulo novo ganha um capítulo novo, numerado, e uma linha no índice.
3. Se a mudança gera uma dúvida comum, acrescente uma pergunta em `perguntas-frequentes.md`.
4. Acrescente uma linha em `docs/manual/novidades.md` na data do dia, com o link do capítulo.
5. Confira permissões no servidor (`app/api/*/route.ts`), não só na tela: o manual descreve o que o servidor permite.

Escrita do manual: português simples, frases curtas, segunda pessoa ("clique em..."), negrito nos nomes de botões e menus. Exemplos sempre fictícios (ex.: "Ana Souza", "Padaria Exemplo", "Clínica Modelo"): nunca nomes de pessoas, clientes, e-mails ou dados reais.

Mudanças sem efeito para quem usa (refatoração, testes, performance invisível, infraestrutura) não mexem no manual.

## Outras regras

- Nunca abra nem faça commit das planilhas `.xlsx` (têm dados de clientes). `backups/` e `video/` ficam fora do git.
- Não exponha tokens ou segredos em código, commits ou documentação.

## Contexto do projeto

**O que é:** Portal interno de uma equipe de software e suporte: demandas, chamados com prazo, agenda e calendário, escala de atendimento, projetos e sprints, clientes, base de conhecimento, chat com chamadas, pessoas, avaliações, painel da liderança, copa e administração.

**Objetivo:** reunir o trabalho diário da equipe num lugar só, com permissões por pessoa.

**Estado:** desenvolvido, funcionando e em uso. Há um redesign em alinhamento (ver `specs/memoria.md`).

**Tecnologias:** TypeScript, React 19, Next 16 com vinext/Vite, Cloudflare Worker + D1 + KV + Durable Object, drizzle, zod, CSS próprio, pnpm, Node 22.13+. Detalhes em `specs/arquitetura.md`.

## Antes de agir: consultar a documentação

1. Leia este arquivo.
2. Consulte o documento do assunto:
   - `specs/arquitetura.md`: stack, pastas, rotas, banco, login, permissões, integrações, variáveis, scripts, segurança.
   - `specs/funcionalidades.md`: o que cada módulo faz, arquivos e regras de negócio.
   - `specs/interface.md`: identidade, tokens, layout, componentes e padrões visuais.
   - `specs/memoria.md`: decisões, estado atual, problemas conhecidos e pendências.
3. Abra os arquivos da implementação e entenda como funciona hoje. O código existente é a referência; se a documentação divergir dele, avise.
4. Identifique impactos antes de propor. Em mudança significativa, apresente um plano e espere a aprovação.
5. Se faltar informação ou houver conflito, pergunte.
6. Implemente só o que foi pedido e aprovado, preservando o resto.
7. Depois de uma mudança aprovada e realizada, atualize os documentos em `specs/` (e o manual, conforme a regra acima).

Não invente funcionalidades, integrações ou configurações. Não presuma que algo está implementado sem verificar.

## Preservação do projeto

- O projeto já está desenvolvido e funcional.
- Nunca presuma que o projeto precisa ser reconstruído.
- Preserve a arquitetura existente.
- Não altere funcionalidades sem solicitação explícita.
- Não altere a stack sem autorização.
- Não atualize dependências por iniciativa própria.
- Não remova funcionalidades existentes.
- Não substitua implementações sem justificativa e aprovação.
- Antes de alterações significativas, apresente um plano.

## Proteção das decisões

"Se algum pedido meu contradisser uma decisão registrada em @specs/arquitetura.md, @specs/funcionalidades.md, @specs/interface.md ou @specs/memoria.md, pare e me avise antes de realizar qualquer alteração. Explique qual decisão seria afetada e pergunte se desejo substituí-la."

## Diretrizes técnicas e de desenvolvimento

- Regra testável vai em arquivo `.ts` puro, com teste em `tests/` (o teste não carrega `.tsx`).
- Toda rota confere sessão, perfil e origem; o corpo passa por `app/api-input.ts`. Leia o corpo antes de responder cedo.
- Mudança no banco: altere `db/schema.ts` e crie a migração em `drizzle/`.
- CSS novo usa os tokens de `app/globals.css`; ao mudar cores, rode `node scripts/build-dark-theme.mjs`.
- Considere o limite diário do plano gratuito da Cloudflare: não crie consultas repetidas sem medir.
- Verifique antes de concluir: `npm run typecheck`, `npm run lint`, `npm test`, `npm run test:a11y`, `npm run build`; com o `dev` rodando, `npm run test:flows` e `npm run test:permissions`.
- Peça autorização antes de cada envio (push) e de cada publicação.
- Não coloque em commits os arquivos de `video/` e `referencias/`.
