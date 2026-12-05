import "server-only";
import { sql } from "drizzle-orm";
import type { DbExecutor } from "@/server/db/client";

export interface RetrievedPassage {
  id: string;
  documentId: string;
  documentTitle: string;
  pageStart: number;
  pageEnd: number;
  heading: string;
  content: string;
  rank: number;
}

const STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "that",
  "this",
  "from",
  "into",
  "your",
  "you",
  "are",
  "was",
  "were",
  "will",
  "shall",
  "have",
  "has",
  "had",
  "not",
  "but",
  "all",
  "any",
  "can",
  "may",
  "its",
  "our",
  "their",
  "about",
  "after",
  "before",
  "between",
  "through",
  "during",
  "under",
  "over",
  "also",
  "each",
  "more",
  "most",
  "some",
  "such",
  "than",
  "then",
  "them",
  "these",
  "those",
  "what",
  "when",
  "where",
  "which",
  "while",
  "who",
  "why",
  "how",
]);

export const buildSearchTerms = (query: string): string[] => {
  const tokens = query
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .map((token) => token.replace(/-+/g, ""))
    .filter(
      (token) =>
        token.length >= 3 && token.length <= 40 && !STOP_WORDS.has(token),
    );

  return [...new Set(tokens)].slice(0, 18);
};

const buildTsQuery = (query: string): string | null => {
  const terms = buildSearchTerms(query);
  if (terms.length === 0) return null;
  return terms.map((term) => `${term}:*`).join(" | ");
};

type RawPassage = {
  id: string;
  documentId: string;
  documentTitle: string;
  pageStart: number;
  pageEnd: number;
  heading: string;
  content: string;
  rank: number;
};

const keywordSearch = async (
  exec: DbExecutor,
  args: {
    workspaceId: string;
    paperId: string;
    query: string;
    limit: number;
  },
): Promise<RetrievedPassage[]> => {
  const tsQuery = buildTsQuery(args.query);
  if (!tsQuery) return [];

  const result = await exec.execute(sql`
    select
      c.id,
      c.document_id as "documentId",
      d.title as "documentTitle",
      c.page_start as "pageStart",
      c.page_end as "pageEnd",
      c.heading,
      c.content,
      ts_rank_cd(c.search_vector, q.query) as rank
    from source_chunks c
    join source_documents d on d.id = c.document_id
    join assignment_sources a
      on a.document_id = c.document_id
      and a.paper_id = ${args.paperId}
    cross join lateral (
      select to_tsquery('english', ${tsQuery}) as query
    ) q
    where c.workspace_id = ${args.workspaceId}
      and c.search_vector @@ q.query
    order by rank desc, c.chunk_index asc
    limit ${args.limit}
  `);

  return Array.from(result as unknown as RawPassage[]);
};

const containsSearch = async (
  exec: DbExecutor,
  args: {
    workspaceId: string;
    paperId: string;
    query: string;
    limit: number;
  },
): Promise<RetrievedPassage[]> => {
  const terms = buildSearchTerms(args.query).slice(0, 4);
  if (terms.length === 0) return [];

  const patterns = terms.map((term) => `%${term}%`);

  const result = await exec.execute(sql`
    select
      c.id,
      c.document_id as "documentId",
      d.title as "documentTitle",
      c.page_start as "pageStart",
      c.page_end as "pageEnd",
      c.heading,
      c.content,
      0::real as rank
    from source_chunks c
    join source_documents d on d.id = c.document_id
    join assignment_sources a
      on a.document_id = c.document_id
      and a.paper_id = ${args.paperId}
    where c.workspace_id = ${args.workspaceId}
      and (
        c.content ilike ${patterns[0] ?? "%"}
        or c.content ilike ${patterns[1] ?? patterns[0] ?? "%"}
        or c.content ilike ${patterns[2] ?? patterns[0] ?? "%"}
        or c.content ilike ${patterns[3] ?? patterns[0] ?? "%"}
      )
    order by c.document_id, c.chunk_index
    limit ${args.limit}
  `);

  return Array.from(result as unknown as RawPassage[]);
};

const firstChunksFallback = async (
  exec: DbExecutor,
  args: {
    workspaceId: string;
    paperId: string;
    limit: number;
  },
): Promise<RetrievedPassage[]> => {
  const result = await exec.execute(sql`
    select distinct on (c.document_id)
      c.id,
      c.document_id as "documentId",
      d.title as "documentTitle",
      c.page_start as "pageStart",
      c.page_end as "pageEnd",
      c.heading,
      c.content,
      0::real as rank
    from source_chunks c
    join source_documents d on d.id = c.document_id
    join assignment_sources a
      on a.document_id = c.document_id
      and a.paper_id = ${args.paperId}
    where c.workspace_id = ${args.workspaceId}
    order by c.document_id, c.chunk_index
    limit ${args.limit}
  `);

  return Array.from(result as unknown as RawPassage[]);
};

const dedupePassages = (passages: RetrievedPassage[]): RetrievedPassage[] => {
  const seen = new Set<string>();
  const output: RetrievedPassage[] = [];

  for (const passage of passages) {
    const key = `${passage.documentId}:${passage.pageStart}:${passage.heading}`;
    if (seen.has(key)) continue;
    seen.add(key);
    output.push(passage);
  }

  return output;
};

/**
 * Retrieval is intentionally hybrid: Postgres full-text ranking first, then a
 * substring pass for exact curriculum terms, then one representative passage
 * per selected source. This guarantees the model always receives grounding
 * material even when a section title is generic.
 */
export const retrievePassages = async (
  exec: DbExecutor,
  args: {
    workspaceId: string;
    paperId: string;
    query: string;
    limit?: number;
  },
): Promise<RetrievedPassage[]> => {
  const limit = args.limit ?? 6;

  const keyword = await keywordSearch(exec, {
    workspaceId: args.workspaceId,
    paperId: args.paperId,
    query: args.query,
    limit,
  });

  if (keyword.length >= Math.min(3, limit)) {
    return dedupePassages(keyword).slice(0, limit);
  }

  const contains = await containsSearch(exec, {
    workspaceId: args.workspaceId,
    paperId: args.paperId,
    query: args.query,
    limit: limit - keyword.length,
  });

  const combined = dedupePassages([...keyword, ...contains]);
  if (combined.length >= Math.min(2, limit)) {
    return combined.slice(0, limit);
  }

  const fallback = await firstChunksFallback(exec, {
    workspaceId: args.workspaceId,
    paperId: args.paperId,
    limit: limit - combined.length,
  });

  return dedupePassages([...combined, ...fallback]).slice(0, limit);
};

export const formatPassagesForPrompt = (
  passages: RetrievedPassage[],
  maxChars = 7_000,
): string => {
  const lines: string[] = [];
  let used = 0;

  passages.forEach((passage, index) => {
    const label = `[S${index + 1}] ${passage.documentTitle} — p.${passage.pageStart}${
      passage.pageEnd > passage.pageStart ? `–${passage.pageEnd}` : ""
    }${passage.heading ? ` — ${passage.heading}` : ""}`;
    const remaining = maxChars - used;
    if (remaining <= 120) return;

    const content =
      passage.content.length > remaining
        ? `${passage.content.slice(0, Math.max(0, remaining - 80))}…`
        : passage.content;

    lines.push(`${label}\n${content}`);
    used += label.length + content.length + 2;
  });

  return lines.join("\n\n");
};
