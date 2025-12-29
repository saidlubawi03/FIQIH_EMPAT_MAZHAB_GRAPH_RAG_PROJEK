/**
 * LLM Evaluation System for GraphRAG with Mazhab Metadata
 * Evaluates answer quality using multiple metrics
 */

import OpenAI from 'openai'
import { MazhabClassification } from './openai'

// ==================== TYPES ====================

export interface EvaluationMetrics {
  relevance: number          // 0-1: How relevant is the answer to the question
  faithfulness: number       // 0-1: How faithful is the answer to the source chunks
  completeness: number       // 0-1: How complete is the answer
  coherence: number         // 0-1: How coherent and well-structured is the answer
  groundedness: number      // 0-1: How well grounded in retrieved context
  overallScore: number      // 0-1: Weighted average
  reasoning: string         // Explanation of the scores
  timestamp: string
}

export interface EvaluationInput {
  question: string
  answer: string
  retrievedChunks: Array<{
    chunk_id: string
    text: string
    mazhab?: string
    bab?: string
    jilid?: string | number
    halaman?: string | number
    score?: number
  }>
  classification?: MazhabClassification
}

export interface EvaluationResult extends EvaluationMetrics {
  question: string
  answer: string
  chunkCount: number
  evaluationDuration: number // milliseconds
  // Mazhab-specific metadata
  mazhab_mode?: string
  mazhab_list?: string[]
  candidateCount?: number
}

// ==================== CONFIGURATION ====================

const EVALUATION_MODEL = 'gpt-4o-mini' 
const WEIGHTS = {
  relevance: 0.3,
  faithfulness: 0.25,
  completeness: 0.2,
  coherence: 0.15,
  groundedness: 0.1,
}

// ==================== EVALUATION ENGINE ====================

export class LLMEvaluator {
  private openai: OpenAI

  constructor(apiKey: string) {
    this.openai = new OpenAI({ apiKey })
  }

  /**
   * Main evaluation function
   */
  async evaluate(input: EvaluationInput): Promise<EvaluationResult> {
    const startTime = Date.now()

    console.log('[Evaluator] Starting evaluation for question:', input.question.substring(0, 50))

    // Run all metrics in parallel for efficiency
    const [relevance, faithfulness, completeness, coherence, groundedness] = await Promise.all([
      this.evaluateRelevance(input),
      this.evaluateFaithfulness(input),
      this.evaluateCompleteness(input),
      this.evaluateCoherence(input),
      this.evaluateGroundedness(input),
    ])

    // Calculate overall score
    const overallScore =
      relevance * WEIGHTS.relevance +
      faithfulness * WEIGHTS.faithfulness +
      completeness * WEIGHTS.completeness +
      coherence * WEIGHTS.coherence +
      groundedness * WEIGHTS.groundedness

    const duration = Date.now() - startTime

    const result: EvaluationResult = {
      question: input.question,
      answer: input.answer,
      chunkCount: input.retrievedChunks.length,
      relevance,
      faithfulness,
      completeness,
      coherence,
      groundedness,
      overallScore,
      reasoning: this.generateReasoningSummary({
        relevance,
        faithfulness,
        completeness,
        coherence,
        groundedness,
      }),
      timestamp: new Date().toISOString(),
      evaluationDuration: duration,
      // Add mazhab metadata
      mazhab_mode: input.classification?.mazhab_mode,
      mazhab_list: input.classification?.mazhab_list,
    }

    console.log('[Evaluator] Evaluation completed:', {
      overallScore: overallScore.toFixed(3),
      duration: `${duration}ms`,
    })

    return result
  }

  /**
   * Evaluates how relevant the answer is to the question
   */
  private async evaluateRelevance(input: EvaluationInput): Promise<number> {
    const prompt = `Evaluate the relevance of the answer to the question on a scale of 0 to 1.

Question: ${input.question}

Answer: ${input.answer}

Consider:
* Does the answer address the question directly?
* Is the answer focused on what was asked?
* Are there irrelevant tangents?

Respond with ONLY a number between 0 and 1 (e.g., 0.85)`

    return this.getNumericScore(prompt)
  }

  /**
   * Evaluates how faithful the answer is to the source material
   */
  private async evaluateFaithfulness(input: EvaluationInput): Promise<number> {
    const contextText = input.retrievedChunks
      .map((c, i) => `[Chunk ${i + 1} - ${c.mazhab || 'Unknown'}]: ${c.text}`)
      .join('\n\n')

    const prompt = `Evaluate how faithful the answer is to the provided source chunks on a scale of 0 to 1.

Question: ${input.question}

Source Chunks:
${contextText}

Answer: ${input.answer}

Consider:
* Does the answer contain information not in the source chunks?
* Are there factual contradictions with the sources?
* Is the answer grounded in the provided context?

Respond with ONLY a number between 0 and 1 (e.g., 0.92)`

    return this.getNumericScore(prompt)
  }

  /**
   * Evaluates how complete the answer is
   */
  private async evaluateCompleteness(input: EvaluationInput): Promise<number> {
    const prompt = `Evaluate how complete the answer is for the question on a scale of 0 to 1.

Question: ${input.question}

Answer: ${input.answer}

Consider:
* Does the answer cover all aspects of the question?
* Are important details missing?
* Is the answer sufficiently comprehensive?

Respond with ONLY a number between 0 and 1 (e.g., 0.78)`

    return this.getNumericScore(prompt)
  }

  /**
   * Evaluates how coherent and well-structured the answer is
   */
  private async evaluateCoherence(input: EvaluationInput): Promise<number> {
    const prompt = `Evaluate the coherence and structure of the answer on a scale of 0 to 1.

Answer: ${input.answer}

Consider:
* Is the answer well-organized and logical?
* Are ideas connected smoothly?
* Is the language clear and understandable?
* Are there contradictions within the answer?

Respond with ONLY a number between 0 and 1 (e.g., 0.88)`

    return this.getNumericScore(prompt)
  }

  /**
   * Evaluates how well the answer is grounded in retrieved context
   */
  private async evaluateGroundedness(input: EvaluationInput): Promise<number> {
    const contextText = input.retrievedChunks
      .map((c, i) => `[Chunk ${i + 1} - ${c.mazhab || 'Unknown'}]: ${c.text}`)
      .join('\n\n')

    const prompt = `Evaluate how well the answer is grounded in the retrieved context on a scale of 0 to 1.

Retrieved Context:
${contextText}

Answer: ${input.answer}

Consider:
* Are specific details from the context used appropriately?
* Does the answer synthesize information from multiple chunks effectively?
* Is there unnecessary speculation beyond the context?

Respond with ONLY a number between 0 and 1 (e.g., 0.81)`

    return this.getNumericScore(prompt)
  }

  /**
   * Helper function to get numeric score from LLM
   */
  private async getNumericScore(prompt: string): Promise<number> {
    try {
      const response = await this.openai.chat.completions.create({
        model: EVALUATION_MODEL,
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.1, // Low temperature for consistent scoring
        max_tokens: 10,
      })

      const content = response.choices[0]?.message?.content?.trim() || '0'
      const score = parseFloat(content)

      // Validate score is between 0 and 1
      if (isNaN(score) || score < 0 || score > 1) {
        console.warn('[Evaluator] Invalid score received:', content, 'defaulting to 0.5')
        return 0.5
      }

      return score
    } catch (error) {
      console.error('[Evaluator] Error getting score:', error)
      return 0.5 // Default fallback
    }
  }

  /**
   * Generate human-readable reasoning summary
   */
  private generateReasoningSummary(metrics: Omit<EvaluationMetrics, 'overallScore' | 'reasoning' | 'timestamp'>): string {
    const parts: string[] = []

    if (metrics.relevance < 0.6) {
      parts.push('Answer lacks relevance to the question')
    } else if (metrics.relevance > 0.8) {
      parts.push('Highly relevant answer')
    }

    if (metrics.faithfulness < 0.6) {
      parts.push('Contains information not supported by sources')
    } else if (metrics.faithfulness > 0.8) {
      parts.push('Well-grounded in source material')
    }

    if (metrics.completeness < 0.6) {
      parts.push('Answer is incomplete')
    } else if (metrics.completeness > 0.8) {
      parts.push('Comprehensive coverage')
    }

    if (metrics.coherence < 0.6) {
      parts.push('Lacks coherence or clarity')
    } else if (metrics.coherence > 0.8) {
      parts.push('Well-structured and coherent')
    }

    if (metrics.groundedness < 0.6) {
      parts.push('Poorly grounded in context')
    }

    return parts.length > 0 ? parts.join('. ') : 'Good overall quality'
  }
}

// ==================== EVALUATION STORAGE ====================

export class EvaluationLogger {
  private evaluations: EvaluationResult[] = []
  private logFilePath: string

  constructor(logFilePath: string = '/tmp/llm-evaluations.json') {
    this.logFilePath = logFilePath
    this.loadExistingLogs()
  }

  /**
   * Log an evaluation result
   */
  log(result: EvaluationResult): void {
    this.evaluations.push(result)
    console.log('[EvaluationLogger] Logged evaluation:', {
      question: result.question.substring(0, 50),
      overallScore: result.overallScore.toFixed(3),
      mazhab_mode: result.mazhab_mode,
      timestamp: result.timestamp,
    })
    this.saveToFile()
  }

  /**
   * Get all evaluations
   */
  getAll(): EvaluationResult[] {
    return this.evaluations
  }

  /**
   * Get statistics
   */
  getStatistics(): {
    count: number
    averageScore: number
    averageRelevance: number
    averageFaithfulness: number
    averageCompleteness: number
    averageCoherence: number
    averageGroundedness: number
    lowScoreCount: number
    mazhabModeDistribution: Record<string, number>
  } {
    if (this.evaluations.length === 0) {
      return {
        count: 0,
        averageScore: 0,
        averageRelevance: 0,
        averageFaithfulness: 0,
        averageCompleteness: 0,
        averageCoherence: 0,
        averageGroundedness: 0,
        lowScoreCount: 0,
        mazhabModeDistribution: {},
      }
    }

    const sum = (key: keyof EvaluationResult) =>
      this.evaluations.reduce((acc, evaluation) => acc + (evaluation[key] as number), 0) / this.evaluations.length

    // Calculate mazhab mode distribution
    const mazhabModeDistribution: Record<string, number> = {}
    for (const evaluation of this.evaluations) {
      const mode = evaluation.mazhab_mode || 'unknown'
      mazhabModeDistribution[mode] = (mazhabModeDistribution[mode] || 0) + 1
    }

    return {
      count: this.evaluations.length,
      averageScore: sum('overallScore'),
      averageRelevance: sum('relevance'),
      averageFaithfulness: sum('faithfulness'),
      averageCompleteness: sum('completeness'),
      averageCoherence: sum('coherence'),
      averageGroundedness: sum('groundedness'),
      lowScoreCount: this.evaluations.filter(evaluation => evaluation.overallScore < 0.6).length,
      mazhabModeDistribution,
    }
  }

  /**
   * Save evaluations to file
   */
  private saveToFile(): void {
    try {
      const fs = require('fs')
      fs.writeFileSync(this.logFilePath, JSON.stringify(this.evaluations, null, 2))
    } catch (error) {
      console.error('[EvaluationLogger] Error saving to file:', error)
    }
  }

  /**
   * Load existing logs
   */
  private loadExistingLogs(): void {
    try {
      const fs = require('fs')
      if (fs.existsSync(this.logFilePath)) {
        const data = fs.readFileSync(this.logFilePath, 'utf-8')
        this.evaluations = JSON.parse(data)
        console.log('[EvaluationLogger] Loaded', this.evaluations.length, 'existing evaluations')
      }
    } catch (error) {
      console.error('[EvaluationLogger] Error loading logs:', error)
      this.evaluations = []
    }
  }

  /**
   * Clear all logs
   */
  clear(): void {
    this.evaluations = []
    this.saveToFile()
  }
}

// ==================== SINGLETON INSTANCES ====================

let evaluatorInstance: LLMEvaluator | null = null
let loggerInstance: EvaluationLogger | null = null

export function getEvaluator(apiKey: string): LLMEvaluator {
  if (!evaluatorInstance) {
    evaluatorInstance = new LLMEvaluator(apiKey)
  }
  return evaluatorInstance
}

export function getLogger(): EvaluationLogger {
  if (!loggerInstance) {
    loggerInstance = new EvaluationLogger()
  }
  return loggerInstance
}