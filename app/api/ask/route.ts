import { NextRequest, NextResponse } from 'next/server'
import { answerFiqhWithMazhabRouting } from '@/app/lib/graph-rag'
import { transformSubgraphToD3Format } from '@/app/lib/graph-visualizer'
import { getEvaluator, getLogger, EvaluationInput } from '@/app/lib/evaluation-system'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Enable/disable evaluation (can be controlled via environment variable)
const EVALUATION_ENABLED = process.env.ENABLE_LLM_EVALUATION !== 'false'

/**
 * POST /api/ask
 * Body: { question: string }
 * Returns: { 
 *   answer: string, 
 *   rewrittenQuery: string,
 *   classification: {...},
 *   graph: { nodes: [...], links: [...] },
 *   meta: {...}
 * }
 * 
 * Now includes automatic LLM evaluation in the background
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { question } = body

    if (!question || typeof question !== 'string') {
      return NextResponse.json(
        { error: 'Question is required and must be a string' },
        { status: 400 }
      )
    }

    console.log('[API /ask] Received question:', question)

    // Run Hybrid Graph RAG pipeline with Mazhab Routing
    const result = await answerFiqhWithMazhabRouting(question, 5)

    // Transform graph data for D3 visualization
    const graphForVisualization = transformSubgraphToD3Format(result.graph)

    console.log('[API /ask] Generated answer successfully')
    console.log('[API /ask] Classification:', result.classification)
    console.log('[API /ask] Meta:', result.meta)

    // Prepare response
    const response = {
      answer: result.answer,
      rewrittenQuery: result.rewrittenQuery,
      classification: result.classification,
      usedChunks: result.usedChunks,
      graph: graphForVisualization,
      meta: result.meta,
    }

    // Run evaluation in the background (non-blocking)
    if (EVALUATION_ENABLED && process.env.OPENAI_API_KEY) {
      runEvaluationInBackground(question, result)
    }

    return NextResponse.json(response, { status: 200 })
  } catch (error: any) {
    console.error('[API /ask] Error:', error)

    return NextResponse.json(
      {
        error: 'Internal server error',
        message: error.message || 'Unknown error occurred',
      },
      { status: 500 }
    )
  }
}

/**
 * Run evaluation asynchronously without blocking the response
 */
async function runEvaluationInBackground(
  question: string,
  result: any
): Promise<void> {
  try {
    // Don't await this - let it run in background
    setImmediate(async () => {
      try {
        const apiKey = process.env.OPENAI_API_KEY!
        const evaluator = getEvaluator(apiKey)
        const logger = getLogger()

        const evaluationInput: EvaluationInput = {
          question,
          answer: result.answer,
          retrievedChunks: result.usedChunks.map((chunk: any) => ({
            chunk_id: chunk.chunk_id || '',
            text: chunk.text || '',
            mazhab: chunk.mazhab,
            bab: chunk.bab,
            jilid: chunk.jilid,
            halaman: chunk.halaman,
            score: chunk.score,
          })),
          classification: result.classification,
        }

        console.log('[Evaluation] Starting background evaluation...')
        const evalResult = await evaluator.evaluate(evaluationInput)
        
        // Add additional metadata
        evalResult.candidateCount = result.meta?.candidateCount

        // Log the result
        logger.log(evalResult)

        // Print summary to console
        console.log('[Evaluation] ═══════════════════════════════════════')
        console.log('[Evaluation] Question:', question.substring(0, 60) + '...')
        console.log('[Evaluation] Mazhab Mode:', evalResult.mazhab_mode || 'N/A')
        console.log('[Evaluation] Mazhab List:', evalResult.mazhab_list?.join(', ') || 'N/A')
        console.log('[Evaluation] Overall Score:', evalResult.overallScore.toFixed(3))
        console.log('[Evaluation] - Relevance:', evalResult.relevance.toFixed(3))
        console.log('[Evaluation] - Faithfulness:', evalResult.faithfulness.toFixed(3))
        console.log('[Evaluation] - Completeness:', evalResult.completeness.toFixed(3))
        console.log('[Evaluation] - Coherence:', evalResult.coherence.toFixed(3))
        console.log('[Evaluation] - Groundedness:', evalResult.groundedness.toFixed(3))
        console.log('[Evaluation] Reasoning:', evalResult.reasoning)
        console.log('[Evaluation] ═══════════════════════════════════════')

        // Log statistics periodically (every 10 evaluations)
        const stats = logger.getStatistics()
        if (stats.count % 10 === 0) {
          console.log('[Evaluation] ────── STATISTICS ──────')
          console.log('[Evaluation] Total Evaluations:', stats.count)
          console.log('[Evaluation] Average Score:', stats.averageScore.toFixed(3))
          console.log('[Evaluation] Low Score Count (<0.6):', stats.lowScoreCount)
          console.log('[Evaluation] Mazhab Mode Distribution:', stats.mazhabModeDistribution)
          console.log('[Evaluation] ─────────────────────────')
        }
      } catch (error) {
        console.error('[Evaluation] Background evaluation failed:', error)
      }
    })
  } catch (error) {
    console.error('[Evaluation] Error setting up background evaluation:', error)
  }
}