import { z } from 'zod';
import { prisma } from '../../config/db.js';
import { env } from '../../config/env.js';
import { AppError } from '../../utils/AppError.js';
import { buildPaginationMeta } from '../../utils/pagination.js';
import { buildVisibilityWhere } from '../tickets/tickets.service.js';
import { embedKnowledgeTexts, generateGroundedCopilot } from '../ai/gemini.provider.js';

const ARTICLE_INCLUDE = {
  category: { select: { id: true, name: true } },
  author: { select: { id: true, name: true } },
  _count: { select: { chunks: true } },
};
const copilotResultSchema = z.object({
  troubleshooting: z.string().trim().max(4000),
  draftResponse: z.string().trim().max(3000),
  sourceIds: z.array(z.string()).max(20),
});

function assertSupportRole(actor) {
  if (!['AGENT', 'ADMIN'].includes(actor.role)) throw new AppError('Knowledge tools are not available', 403, 'FORBIDDEN');
}

export function chunkArticle(content, maxChars = 1100, overlap = 140) {
  const normalized = content.replace(/\r/g, '').trim();
  const chunks = [];
  let start = 0;
  while (start < normalized.length) {
    let end = Math.min(start + maxChars, normalized.length);
    if (end < normalized.length) {
      const boundary = normalized.lastIndexOf(' ', end);
      if (boundary > start + maxChars * 0.65) end = boundary;
    }
    const text = normalized.slice(start, end).trim();
    if (text) chunks.push(text);
    if (end >= normalized.length) break;
    start = Math.max(start + 1, end - overlap);
  }
  return chunks;
}

function articleWhere(actor, filters) {
  const where = actor.role === 'ADMIN'
    ? { ...(filters.status ? { status: filters.status } : {}) }
    : { OR: [{ status: 'PUBLISHED' }, { status: 'DRAFT', authorId: actor.id }] };
  if (filters.categoryId) where.categoryId = filters.categoryId;
  if (filters.tag) where.tags = { has: filters.tag };
  if (filters.q) where.AND = [{ OR: ['title', 'summary', 'content'].map((field) => ({ [field]: { contains: filters.q, mode: 'insensitive' } })) }];
  return where;
}

function uniqueTags(tags = []) {
  return [...new Set(tags.map((tag) => tag.trim()).filter(Boolean))];
}

async function saveChunks(articleId, content) {
  const pieces = chunkArticle(content);
  await prisma.$transaction(async (tx) => {
    await tx.knowledgeChunk.deleteMany({ where: { articleId } });
    await tx.knowledgeChunk.createMany({ data: pieces.map((text, ordinal) => ({ articleId, ordinal, content: text })) });
  });
  if (!env.GEMINI_API_KEY || !pieces.length) return;
  try {
    const embedded = await embedKnowledgeTexts(pieces, 'RETRIEVAL_DOCUMENT');
    await prisma.$transaction(embedded.map((embedding, ordinal) => prisma.knowledgeChunk.updateMany({
      where: { articleId, ordinal }, data: { embedding: embedding.values, embeddingModel: embedding.model },
    })));
  } catch (error) {
    console.warn('Knowledge article saved without embeddings', JSON.stringify({ articleId, category: error.category || 'EMBEDDING_UNAVAILABLE' }));
  }
}

function assertCanEdit(actor, article) {
  if (actor.role === 'ADMIN') return;
  if (article.authorId !== actor.id || article.status !== 'DRAFT') throw new AppError('Only your draft articles can be edited', 403, 'KNOWLEDGE_FORBIDDEN');
}

export async function listArticles(actor, filters) {
  assertSupportRole(actor);
  const where = articleWhere(actor, filters);
  const skip = (filters.page - 1) * filters.limit;
  const [items, total] = await Promise.all([
    prisma.knowledgeArticle.findMany({ where, skip, take: filters.limit, orderBy: [{ updatedAt: 'desc' }], include: ARTICLE_INCLUDE }),
    prisma.knowledgeArticle.count({ where }),
  ]);
  return { items, meta: buildPaginationMeta({ page: filters.page, limit: filters.limit, total }) };
}

export async function getArticle(actor, id) {
  assertSupportRole(actor);
  const article = await prisma.knowledgeArticle.findUnique({ where: { id }, include: ARTICLE_INCLUDE });
  if (!article || (actor.role !== 'ADMIN' && article.status !== 'PUBLISHED' && !(article.status === 'DRAFT' && article.authorId === actor.id))) throw new AppError('Knowledge article not found', 404, 'KNOWLEDGE_NOT_FOUND');
  return article;
}

export async function createArticle(actor, input) {
  assertSupportRole(actor);
  const categoryId = input.categoryId ?? null;
  if (categoryId && !(await prisma.category.findFirst({ where: { id: categoryId, isActive: true }, select: { id: true } }))) throw new AppError('Active category not found', 404, 'CATEGORY_NOT_FOUND');
  const article = await prisma.knowledgeArticle.create({
    data: { ...input, categoryId, tags: uniqueTags(input.tags), authorId: actor.id }, include: ARTICLE_INCLUDE,
  });
  await saveChunks(article.id, article.content);
  return getArticle(actor, article.id);
}

export async function updateArticle(actor, id, input) {
  assertSupportRole(actor);
  const existing = await prisma.knowledgeArticle.findUnique({ where: { id } });
  if (!existing) throw new AppError('Knowledge article not found', 404, 'KNOWLEDGE_NOT_FOUND');
  assertCanEdit(actor, existing);
  if (input.categoryId && !(await prisma.category.findFirst({ where: { id: input.categoryId, isActive: true }, select: { id: true } }))) throw new AppError('Active category not found', 404, 'CATEGORY_NOT_FOUND');
  const data = { ...input };
  if (input.tags) data.tags = uniqueTags(input.tags);
  if (input.categoryId === null) data.categoryId = null;
  const article = await prisma.knowledgeArticle.update({ where: { id }, data, include: ARTICLE_INCLUDE });
  if (input.content !== undefined) await saveChunks(id, article.content);
  return getArticle(actor, id);
}

export async function publishArticle(actor, id) {
  assertSupportRole(actor);
  const article = await prisma.knowledgeArticle.findUnique({ where: { id } });
  if (!article) throw new AppError('Knowledge article not found', 404, 'KNOWLEDGE_NOT_FOUND');
  if (actor.role !== 'ADMIN') throw new AppError('Only admins can publish knowledge articles', 403, 'KNOWLEDGE_FORBIDDEN');
  const updated = await prisma.knowledgeArticle.update({ where: { id }, data: { status: 'PUBLISHED', publishedAt: new Date() }, include: ARTICLE_INCLUDE });
  return updated;
}

export async function archiveArticle(actor, id) {
  assertSupportRole(actor);
  if (actor.role !== 'ADMIN') throw new AppError('Only admins can archive knowledge articles', 403, 'KNOWLEDGE_FORBIDDEN');
  const updated = await prisma.knowledgeArticle.updateMany({ where: { id }, data: { status: 'ARCHIVED' } });
  if (!updated.count) throw new AppError('Knowledge article not found', 404, 'KNOWLEDGE_NOT_FOUND');
  return getArticle(actor, id);
}

function tokens(value) {
  return [...new Set(value.toLowerCase().match(/[a-z0-9]{3,}/g) || [])].slice(0, 12);
}

function cosine(a, b) {
  if (!Array.isArray(a) || a.length !== b.length || !a.length) return 0;
  let dot = 0; let aNorm = 0; let bNorm = 0;
  for (let i = 0; i < a.length; i += 1) { dot += a[i] * b[i]; aNorm += a[i] ** 2; bNorm += b[i] ** 2; }
  return aNorm && bNorm ? dot / Math.sqrt(aNorm * bNorm) : 0;
}

async function retrieveArticleSources(query) {
  let queryVector = null;
  if (env.GEMINI_API_KEY) {
    try { queryVector = (await embedKnowledgeTexts([query], 'RETRIEVAL_QUERY'))[0]?.values || null; } catch (error) {
      console.warn('Copilot query embedding unavailable', JSON.stringify({ category: error.category || 'EMBEDDING_UNAVAILABLE' }));
      queryVector = null;
    }
  }
  const chunks = await prisma.knowledgeChunk.findMany({
    where: { article: { status: 'PUBLISHED' } },
    take: 5000,
    include: { article: { select: { id: true, title: true, summary: true, category: { select: { name: true } }, tags: true } } },
  });
  const words = tokens(query);
  const ranked = chunks.map((chunk) => {
    const text = `${chunk.article.title} ${chunk.article.summary || ''} ${chunk.content} ${chunk.article.tags.join(' ')}`.toLowerCase();
    const lexical = words.reduce((sum, word) => sum + (text.includes(word) ? 1 : 0), 0) / Math.max(words.length, 1);
    const vector = queryVector ? cosine(chunk.embedding, queryVector) : 0;
    return { chunk, score: queryVector ? vector + lexical * 0.08 : lexical };
  }).filter((row) => row.score > 0).sort((a, b) => b.score - a.score).slice(0, 6);
  const byArticle = new Map();
  for (const { chunk } of ranked) {
    if (!byArticle.has(chunk.articleId)) byArticle.set(chunk.articleId, {
      id: `article:${chunk.article.id}`, type: 'knowledge_article', title: chunk.article.title,
      category: chunk.article.category?.name || null, path: `/knowledge/${chunk.article.id}`, excerpt: chunk.content,
    });
  }
  return [...byArticle.values()].slice(0, 4);
}

async function retrieveResolvedTicketSources(actor, query) {
  const words = tokens(query).slice(0, 6);
  if (!words.length) return [];
  const visibility = buildVisibilityWhere(actor);
  const tickets = await prisma.ticket.findMany({
    where: { AND: [
      visibility,
      { status: { in: ['RESOLVED', 'CLOSED'] } },
      { OR: words.flatMap((word) => [
        { title: { contains: word, mode: 'insensitive' } },
        { description: { contains: word, mode: 'insensitive' } },
      ]) },
    ] },
    take: 5,
    orderBy: { updatedAt: 'desc' },
    select: {
      id: true, ticketNumber: true, title: true, description: true,
      category: { select: { name: true } },
      comments: { where: { isInternal: false }, select: { body: true }, orderBy: { createdAt: 'desc' }, take: 3 },
    },
  });
  return tickets.map((ticket) => ({
    id: `ticket:${ticket.id}`, type: 'resolved_ticket', title: `Resolved ticket #${ticket.ticketNumber}: ${ticket.title}`,
    category: ticket.category.name, path: `/tickets/${ticket.id}`,
    excerpt: [ticket.description, ...ticket.comments.map((comment) => comment.body)].join('\n').slice(0, 1600),
  }));
}

export async function copilotForTicket(actor, ticketId, { question } = {}) {
  assertSupportRole(actor);
  const visibility = buildVisibilityWhere(actor);
  const ticket = await prisma.ticket.findFirst({
    where: { id: ticketId, ...visibility },
    select: { id: true, ticketNumber: true, title: true, description: true, category: { select: { name: true } }, status: true },
  });
  if (!ticket) throw new AppError('Ticket not found', 404, 'TICKET_NOT_FOUND');
  const query = `${ticket.title}\n${ticket.description}\n${question || ''}`;
  const [articles, resolvedTickets] = await Promise.all([
    retrieveArticleSources(query), retrieveResolvedTicketSources(actor, query),
  ]);
  const sources = [...articles, ...resolvedTickets].slice(0, 8);
  if (!sources.length) return { troubleshooting: 'No published knowledge articles or relevant resolved tickets were found.', draftResponse: '', sources: [] };
  const generated = await generateGroundedCopilot({
    question: question || 'Suggest safe troubleshooting steps and a concise response to the requester.',
    ticket: { title: ticket.title, description: ticket.description, category: ticket.category.name, status: ticket.status },
    sources: sources.map(({ id, title, category, excerpt }) => ({ id, title, category, excerpt })),
  });
  const result = copilotResultSchema.parse(generated.data);
  const sourceById = new Map(sources.map((source) => [source.id, source]));
  const cited = [...new Set(result.sourceIds)].filter((id) => sourceById.has(id));
  if (!cited.length) return { troubleshooting: 'The retrieved material did not support a grounded suggestion.', draftResponse: '', sources: [] };
  return { troubleshooting: result.troubleshooting, draftResponse: result.draftResponse, sources: cited.map((id) => sourceById.get(id)), model: generated.model };
}
