// Quem lê cada artigo da base. Toda consulta de artigos passa por aqui, para a permissão valer em todo lugar
// (tela, busca, IA, exportação) e não só na lista.
import { eq, inArray, or, type SQL } from "drizzle-orm";
import type { getDb } from "../db";
import { kbArticles, kbArticleTeams, teamMembers } from "../db/schema";

type Db = ReturnType<typeof getDb>;

/** Condição SQL com o que a pessoa pode ler; undefined = tudo (administrador). */
export async function readableArticles(db: Db, member: { id: number; role: string }): Promise<SQL | undefined> {
  if (member.role === "admin") return undefined;
  const mine = await db.select({ teamId: teamMembers.teamId }).from(teamMembers).where(eq(teamMembers.memberId, member.id));
  const viaTeam = mine.length ? inArray(kbArticles.id, db.select({ id: kbArticleTeams.articleId }).from(kbArticleTeams).where(inArray(kbArticleTeams.teamId, mine.map((row) => row.teamId)))) : undefined;
  return or(eq(kbArticles.visibility, "all"), eq(kbArticles.createdById, member.id), viaTeam);
}

/** Só o que qualquer pessoa da equipe pode ler (usado por quem não é da equipe, como o atendimento automático). */
export const publicArticles = eq(kbArticles.visibility, "all");
