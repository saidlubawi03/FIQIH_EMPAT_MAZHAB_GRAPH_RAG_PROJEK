import { NextRequest, NextResponse } from 'next/server'
import { getLogger } from '@/app/lib/evaluation-system'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * GET /api/evaluation/stats
 * Returns statistics and recent evaluations with mazhab metadata
 */
export async function GET(request: NextRequest) {
  try {
    const logger = getLogger()
    const stats = logger.getStatistics()
    const allEvaluations = logger.getAll()
    
    // Get last 20 evaluations
    const recentEvaluations = allEvaluations.slice(-20).reverse()

    return NextResponse.json(
      {
        statistics: {
          ...stats,
          // Add mazhab-specific insights
          mazhabInsights: {
            totalWithMazhab: allEvaluations.filter(e => e.mazhab_mode).length,
            singleModeCount: allEvaluations.filter(e => e.mazhab_mode === 'single').length,
            compareModeCount: allEvaluations.filter(e => e.mazhab_mode === 'compare').length,
            generalModeCount: allEvaluations.filter(e => e.mazhab_mode === 'general').length,
          },
        },
        recentEvaluations: recentEvaluations.map(e => ({
          timestamp: e.timestamp,
          question: e.question.substring(0, 100),
          overallScore: e.overallScore,
          relevance: e.relevance,
          faithfulness: e.faithfulness,
          completeness: e.completeness,
          coherence: e.coherence,
          groundedness: e.groundedness,
          reasoning: e.reasoning,
          chunkCount: e.chunkCount,
          evaluationDuration: e.evaluationDuration,
          // Mazhab metadata
          mazhab_mode: e.mazhab_mode,
          mazhab_list: e.mazhab_list,
          candidateCount: e.candidateCount,
        })),
      },
      { status: 200 }
    )
  } catch (error: any) {
    console.error('[API /evaluation/stats] Error:', error)
    return NextResponse.json(
      {
        error: 'Failed to get evaluation statistics',
        message: error.message,
      },
      { status: 500 }
    )
  }
}

/**
 * DELETE /api/evaluation/stats
 * Clear all evaluation logs
 */
export async function DELETE(request: NextRequest) {
  try {
    const logger = getLogger()
    logger.clear()

    return NextResponse.json(
      { message: 'All evaluation logs cleared successfully' },
      { status: 200 }
    )
  } catch (error: any) {
    console.error('[API /evaluation/stats] Error:', error)
    return NextResponse.json(
      {
        error: 'Failed to clear evaluation logs',
        message: error.message,
      },
      { status: 500 }
    )
  }
}