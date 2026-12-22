import { prisma } from '../../config/db.js';
import { AppError } from '../../utils/AppError.js';
import { env } from '../../config/env.js';

export async function getAiMetrics() {
  const [totals, reviewGroups, jobs, failedJobs, low, medium, high, reviewNeeded, evaluations, model, providerCalls] = await Promise.all([
    prisma.classificationResult.aggregate({ _count: { _all: true }, _avg: { latencyMs: true }, _sum: { inputTokens: true, outputTokens: true } }),
    prisma.classificationResult.groupBy({ by: ['reviewStatus'], _count: { _all: true } }),
    prisma.classificationJob.findMany({ select: { status: true, attempts: true } }),
    prisma.classificationJob.count({ where: { status: 'FAILED' } }),
    prisma.classificationResult.count({ where: { confidence: { lt: 0.5 } } }),
    prisma.classificationResult.count({ where: { confidence: { gte: 0.5, lt: 0.8 } } }),
    prisma.classificationResult.count({ where: { confidence: { gte: 0.8 } } }),
    prisma.classificationResult.count({ where: { humanReviewRecommended: true } }),
    prisma.classificationResult.findMany({ where: { evaluation: { isNot: null } }, select: { suggestedCategoryId: true, evaluation: { select: { expectedCategoryId: true } } } }),
    prisma.classificationResult.findFirst({ where: { model: { not: null } }, select: { model: true }, orderBy: { createdAt: 'desc' } }),
    prisma.classificationJob.aggregate({ _sum: { providerCalls: true } }),
  ]);
  const reviewCount = (status) => reviewGroups.find((r) => r.reviewStatus === status)?._count._all || 0;
  const successCount = jobs.filter((j) => j.status === 'SUCCEEDED').length;
  const evaluatedCorrect = evaluations.filter((r) => r.suggestedCategoryId === r.evaluation.expectedCategoryId).length;
  return {
    totalClassifications: successCount, successful: successCount, failed: failedJobs,
    calls: providerCalls._sum.providerCalls || 0, retries: jobs.reduce((sum, j) => sum + Math.max(0, j.attempts - 1), 0),
    categoryAccuracy: evaluations.length >= 10 ? evaluatedCorrect / evaluations.length : null,
    evaluatedCount: evaluations.length,
    confidenceDistribution: { low, medium, high },
    accepted: reviewCount('ACCEPTED'), corrected: reviewCount('CORRECTED'), rejected: reviewCount('REJECTED'),
    acceptanceRate: reviewCount('ACCEPTED') + reviewCount('REJECTED') + reviewCount('CORRECTED') >= 10 ? reviewCount('ACCEPTED') / (reviewCount('ACCEPTED') + reviewCount('REJECTED') + reviewCount('CORRECTED')) : null,
    lowConfidenceReviewCount: reviewNeeded,
    averageLatencyMs: Math.round(totals._avg.latencyMs || 0),
    tokens: { input: totals._sum.inputTokens || 0, output: totals._sum.outputTokens || 0 },
    model: model?.model || null,
    estimatedCostUsd: Number((((totals._sum.inputTokens || 0) / 1_000_000) * env.GEMINI_INPUT_PRICE_PER_MILLION + ((totals._sum.outputTokens || 0) / 1_000_000) * env.GEMINI_OUTPUT_PRICE_PER_MILLION).toFixed(6)),
  };
}

export async function labelEvaluation(actor, classificationId, expectedCategoryId) {
  const category = await prisma.category.findFirst({ where: { id: expectedCategoryId, isActive: true } });
  if (!category) throw new AppError('Active category not found', 404, 'CATEGORY_NOT_FOUND');
  return prisma.classificationEvaluation.upsert({ where: { classificationId }, create: { classificationId, expectedCategoryId, labelerId: actor.id }, update: { expectedCategoryId, labelerId: actor.id } });
}
