import { 
  rewriteQuery, 
  classifyMazhabQuery, 
  generateMazhabRoutedAnswer,
  MazhabClassification 
} from './openai'
import { 
  fetchChunksWithMazhabFilter, 
  fetchSubgraphForChunks,
  MazhabFilterParams,
  ChunkWithMetadata 
} from './neo4j'
import { 
  vectorSimilarityOnCandidates,
  VectorSearchResult 
} from './vector-db'

// ==================== HYBRID GRAPH RAG WITH MAZHAB ROUTING ====================

export interface GraphRAGResult {
  answer: string
  rewrittenQuery: string
  classification: MazhabClassification
  usedChunks: VectorSearchResult[]
  graph: {
    nodes: any[]
    relationships: any[]
  }
  meta: {
    candidateCount: number
    selectedCount: number
    processingTime: number
  }
}

/**
 * Main Hybrid Graph RAG pipeline with Mazhab Routing & Filtering
 * 
 * Pipeline:
 * 1. Query Rewriting
 * 2. Mazhab Classification (routing decision)
 * 3. Neo4j Filtering (graph-based filtering by mazhab)
 * 4. Vector Similarity (only on filtered candidates, Top-K=5)
 * 5. Context Assembly (organized by mazhab)
 * 6. LLM Answer Generation (routed by mazhab_mode)
 * 7. Graph Visualization
 */
export async function answerFiqhWithMazhabRouting(
  originalQuestion: string,
  topK: number = 5
): Promise<GraphRAGResult> {
  const startTime = Date.now()

  console.log('\n' + '='.repeat(80))
  console.log('[Graph RAG] 🚀 Starting Hybrid Graph RAG with Mazhab Routing')
  console.log('[Graph RAG] Question:', originalQuestion)
  console.log('='.repeat(80) + '\n')

  // ==================== STEP 1: QUERY REWRITING ====================
  console.log('[Graph RAG] 📝 Step 1: Query Rewriting...')
  const rewrittenQuery = await rewriteQuery(originalQuestion)
  console.log('[Graph RAG] ✓ Rewritten query:', rewrittenQuery)

  // ==================== STEP 2: MAZHAB CLASSIFICATION ====================
  console.log('\n[Graph RAG] 🔍 Step 2: Mazhab Classification...')
  const classification = await classifyMazhabQuery(originalQuestion)
  console.log('[Graph RAG] ✓ Classification result:')
  console.log('  - Mode:', classification.mazhab_mode)
  console.log('  - Mazhab list:', classification.mazhab_list)
  console.log('  - Bab keyword:', classification.bab_keyword || 'N/A')
  console.log('  - Jilid:', classification.jilid || 'N/A')
  console.log('  - Halaman:', classification.halaman || 'N/A')
  console.log('  - Confidence:', classification.confidence.toFixed(2))

  // ==================== STEP 3: NEO4J FILTERING ====================
  console.log('\n[Graph RAG] 🗂️  Step 3: Neo4j Graph Filtering...')
  
  const filterParams: MazhabFilterParams = {
    mazhab_list:
      classification.mazhab_list && classification.mazhab_list.length > 0
        ? classification.mazhab_list
        : undefined,
    bab_keyword: classification.bab_keyword ?? undefined,
    jilid: classification.jilid ?? undefined,
    halaman: classification.halaman ?? undefined,
  }

  const candidates = await fetchChunksWithMazhabFilter(filterParams)
  console.log(`[Graph RAG] ✓ Found ${candidates.length} candidate chunks after graph filtering`)

  if (candidates.length === 0) {
    console.log('[Graph RAG] ⚠️  No candidates found, returning empty response')
    return {
      answer: 'Maaf, saya tidak menemukan informasi yang relevan untuk menjawab pertanyaan Anda dengan filter yang diberikan.',
      rewrittenQuery,
      classification,
      usedChunks: [],
      graph: { nodes: [], relationships: [] },
      meta: {
        candidateCount: 0,
        selectedCount: 0,
        processingTime: Date.now() - startTime,
      },
    }
  }

  // ==================== STEP 4: VECTOR SIMILARITY ====================
  console.log('\n[Graph RAG] 🔢 Step 4: Vector Similarity on Filtered Candidates...')

  let topChunks: VectorSearchResult[] = []

  if (classification.mazhab_mode === 'compare') {
    // ============ FIX 1: DYNAMIC CHUNK ALLOCATION ============
    const allMazhabs = ['Hanafi', 'Maliki', 'Syafii', 'Hanbali']
    const targetMazhabs =
      classification.mazhab_list && classification.mazhab_list.length > 0
        ? classification.mazhab_list
        : allMazhabs

    // Cek distribusi kandidat per mazhab
    const candidatesPerMazhab: Record<string, ChunkWithMetadata[]> = {}
    for (const mazhab of targetMazhabs) {
      candidatesPerMazhab[mazhab] = candidates.filter(c => c.mazhab === mazhab)
    }

    // Hitung berapa mazhab yang punya kandidat
    const availableMazhabs = targetMazhabs.filter(m => candidatesPerMazhab[m].length > 0)
    console.log(`[VectorDB] Available mazhabs with data: ${availableMazhabs.join(', ')}`)

    if (availableMazhabs.length === 0) {
      console.log('[VectorDB] ⚠️ No mazhab has candidates, fallback to global topK')
      topChunks = await vectorSimilarityOnCandidates(rewrittenQuery, candidates, topK)
    } else {
      // ============ SMART ALLOCATION: Bagi topK secara proporsional ============
      // Misal topK=5 dan ada 4 mazhab → minimal 5 chunks total (bisa lebih kalau proporsional)
      // Target: Ambil setidaknya 2-3 chunks per mazhab yang ada data
      
      const minChunksPerMazhab = 2
      const targetTotalChunks = Math.max(
        topK, 
        availableMazhabs.length * minChunksPerMazhab
      )
      
      // Alokasi chunks per mazhab berdasarkan jumlah kandidat
      const totalCandidates = availableMazhabs.reduce(
        (sum, m) => sum + candidatesPerMazhab[m].length, 
        0
      )
      
      const collected: VectorSearchResult[] = []

      for (const mazhab of availableMazhabs) {
        const candidatesForMazhab = candidatesPerMazhab[mazhab]
        
        // Alokasi proporsional dengan minimum 2 chunks
        const proportion = candidatesForMazhab.length / totalCandidates
        const allocatedChunks = Math.max(
          minChunksPerMazhab,
          Math.ceil(targetTotalChunks * proportion)
        )

        console.log(
          `[VectorDB] Mazhab ${mazhab}: ${candidatesForMazhab.length} candidates → allocating ${allocatedChunks} chunks`
        )

        const topForMazhab = await vectorSimilarityOnCandidates(
          rewrittenQuery,
          candidatesForMazhab,
          allocatedChunks
        )

        collected.push(...topForMazhab)
      }

      // Sort by score dan ambil top chunks (bisa lebih dari topK asli)
      topChunks = collected
        .sort((a, b) => b.score - a.score)
        .slice(0, Math.max(topK, collected.length))

      console.log(`[VectorDB] ✓ Compare mode: collected ${topChunks.length} chunks from ${availableMazhabs.length} mazhabs`)
    }
  } else {
    // Mode single / general: tetap pakai global topK
    topChunks = await vectorSimilarityOnCandidates(rewrittenQuery, candidates, topK)
  }

  console.log(`[Graph RAG] ✓ Selected ${topChunks.length} chunks for LLM context`)

  // ==================== STEP 5: CONTEXT ASSEMBLY ====================
  console.log('\n[Graph RAG] 📋 Step 5: Context Assembly...')
  console.log('[Graph RAG] Organizing context by mazhab for LLM...')

  // ==================== STEP 6: LLM ANSWER GENERATION ====================
  console.log('\n[Graph RAG] 🤖 Step 6: LLM Answer Generation with Mazhab Routing...')
  const answer = await generateMazhabRoutedAnswer(
    originalQuestion,
    topChunks,
    classification
  )
  console.log('[Graph RAG] ✓ Answer generated successfully')

  // ==================== STEP 7: GRAPH VISUALIZATION ====================
  console.log('\n[Graph RAG] 🎨 Step 7: Fetching Graph for Visualization...')
  const chunkIds = topChunks.map(chunk => chunk.chunk_id)
  const graphData = await fetchSubgraphForChunks(chunkIds)
  console.log(
    `[Graph RAG] ✓ Graph data: ${graphData.nodes.length} nodes, ${graphData.relationships.length} relationships`
  )

  const processingTime = Date.now() - startTime

  console.log('\n' + '='.repeat(80))
  console.log('[Graph RAG] ✅ Pipeline Complete!')
  console.log('[Graph RAG] Processing time:', processingTime, 'ms')
  console.log('='.repeat(80) + '\n')

  return {
    answer,
    rewrittenQuery,
    classification,
    usedChunks: topChunks,
    graph: graphData,
    meta: {
      candidateCount: candidates.length,
      selectedCount: topChunks.length,
      processingTime,
    },
  }
}

// ==================== LEGACY FUNCTION (for backward compatibility) ====================

/**
 * @deprecated Use answerFiqhWithMazhabRouting instead
 */
export async function answerQuestionGraphRAG(
  originalQuestion: string,
  topK: number = 5
): Promise<{
  answer: string
  cypherSubgraph: string
  usedChunks: Array<{ chunk_id: string; text: string; score: number }>
}> {
  console.log(
    '[Graph RAG] ⚠️  Using legacy answerQuestionGraphRAG, consider migrating to answerFiqhWithMazhabRouting'
  )

  const result = await answerFiqhWithMazhabRouting(originalQuestion, topK)

  return {
    answer: result.answer,
    cypherSubgraph: '', // Legacy field, no longer used
    usedChunks: result.usedChunks.map(chunk => ({
      chunk_id: chunk.chunk_id,
      text: chunk.text,
      score: chunk.score,
    })),
  }
}