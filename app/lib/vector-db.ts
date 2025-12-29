import { ChromaClient, Collection } from 'chromadb'
import { generateEmbedding } from './openai'
import { ChunkWithMetadata } from './neo4j'

let chromaClient: ChromaClient | null = null
const COLLECTION_NAME = 'fiqih_4_mazhab_chunks'

/**
 * Get Chroma client instance (singleton)
 */
export function getChromaClient(): ChromaClient {
  if (!chromaClient) {
    const host = process.env.CHROMA_HOST || 'localhost'
    const port = parseInt(process.env.CHROMA_PORT || '8000')

    chromaClient = new ChromaClient({
      host: host,
      port: port,
    })
  }

  return chromaClient
}

/**
 * Get or create collection without embedding function
 */
export async function getCollection(): Promise<Collection> {
  const client = getChromaClient()

  try {
    // Try to get existing collection first
    try {
      const collection = await client.getCollection({
        name: COLLECTION_NAME,
      })
      console.log(`[Chroma] Using existing collection: ${COLLECTION_NAME}`)
      return collection
    } catch (getError) {
      // Collection doesn't exist, create new one using the client
      console.log(`[Chroma] Creating new collection: ${COLLECTION_NAME}`)
      
      const collection = await client.createCollection({
        name: COLLECTION_NAME,
        metadata: { 'hnsw:space': 'cosine' },
      })
      
      console.log(`[Chroma] Collection created successfully`)
      return collection
    }
  } catch (error) {
    console.error('[Chroma] Error getting/creating collection:', error)
    throw error
  }
}

/**
 * Add documents to the vector database
 */
export async function addDocuments(
  documents: Array<{
    chunk_id: string
    text: string
    metadata: Record<string, any>
  }>
): Promise<void> {
  if (documents.length === 0) {
    console.log('[Chroma] No documents to add')
    return
  }

  const collection = await getCollection()

  const ids = documents.map(doc => doc.chunk_id)
  const texts = documents.map(doc => doc.text)
  const metadatas = documents.map(doc => doc.metadata)

  console.log(`[Chroma] Generating embeddings for ${documents.length} documents...`)

  // Generate embeddings manually using OpenAI
  const embeddings = await Promise.all(
    texts.map(text => generateEmbedding(text))
  )

  console.log(`[Chroma] Adding ${documents.length} documents to collection...`)

  await collection.add({
    ids,
    documents: texts,
    metadatas,
    embeddings,
  })

  console.log(`[Chroma] Successfully added ${documents.length} documents`)
}

/**
 * Query the vector database
 */
export async function queryVectorDB(
  queryText: string,
  topK: number = 5
): Promise<Array<{ chunk_id: string; text: string; distance: number; metadata: any }>> {
  const collection = await getCollection()

  console.log(`[Chroma] Generating query embedding...`)
  
  // Generate embedding for the query using OpenAI
  const queryEmbedding = await generateEmbedding(queryText)

  const results = await collection.query({
    queryEmbeddings: [queryEmbedding],
    nResults: topK,
  })

  if (!results.ids[0] || !results.documents[0] || !results.distances[0]) {
    console.log('[Chroma] No results found')
    return []
  }

  console.log(`[Chroma] Found ${results.ids[0].length} results`)

  return results.ids[0].map((id, idx) => ({
    chunk_id: id,
    text: results.documents[0][idx] as string,
    distance: results.distances![0][idx] ?? 0,
    metadata: results.metadatas![0][idx] as any,
  }))
}

// ==================== MAZHAB-FILTERED VECTOR SIMILARITY ====================

/**
 * Compute cosine similarity between two vectors
 */
function cosineSimilarity(vecA: number[], vecB: number[]): number {
  if (vecA.length !== vecB.length) {
    throw new Error('Vectors must have the same length')
  }

  let dotProduct = 0
  let normA = 0
  let normB = 0

  for (let i = 0; i < vecA.length; i++) {
    dotProduct += vecA[i] * vecB[i]
    normA += vecA[i] * vecA[i]
    normB += vecB[i] * vecB[i]
  }

  normA = Math.sqrt(normA)
  normB = Math.sqrt(normB)

  if (normA === 0 || normB === 0) {
    return 0
  }

  return dotProduct / (normA * normB)
}

export interface VectorSearchResult {
  chunk_id: string
  text: string
  score: number
  mazhab: string
  bab: string
  jilid: number | string
  halaman: number | string
}

/**
 * Perform vector similarity search on pre-filtered candidates from Neo4j
 * This is the KEY function for mazhab-aware hybrid retrieval
 */
export async function vectorSimilarityOnCandidates(
  query: string,
  candidates: ChunkWithMetadata[],
  topK: number = 5
): Promise<VectorSearchResult[]> {
  if (candidates.length === 0) {
    console.log('[VectorDB] No candidates provided for vector similarity')
    return []
  }

  console.log(`[VectorDB] Computing vector similarity for ${candidates.length} candidates...`)

  // Generate query embedding
  const queryEmbedding = await generateEmbedding(query)

  // Generate embeddings for all candidates
  const candidateEmbeddings = await Promise.all(
    candidates.map(candidate => generateEmbedding(candidate.text))
  )

  // Compute similarity scores
  const results: VectorSearchResult[] = candidates.map((candidate, idx) => ({
    chunk_id: candidate.chunk_id,
    text: candidate.text,
    score: cosineSimilarity(queryEmbedding, candidateEmbeddings[idx]),
    mazhab: candidate.mazhab,
    bab: candidate.bab,
    jilid: candidate.jilid,
    halaman: candidate.halaman,
  }))

  // Sort by score descending and take top K
  const topResults = results
    .sort((a, b) => b.score - a.score)
    .slice(0, topK)

  console.log(`[VectorDB] Top ${topK} results:`)
  topResults.forEach((result, idx) => {
    console.log(`  ${idx + 1}. [${result.mazhab}] Score: ${result.score.toFixed(3)} - ${result.text.substring(0, 60)}...`)
  })

  return topResults
}

/**
 * Retrieve from Chroma (legacy - for backward compatibility)
 */
export async function retrieveFromChroma(
  query: string,
  topK: number = 5
): Promise<Array<{ chunk_id: string; text: string; score: number }>> {
  const results = await queryVectorDB(query, topK)

  return results.map(result => ({
    chunk_id: result.chunk_id,
    text: result.text,
    score: 1 - result.distance, // Convert distance to similarity score
  }))
}

/**
 * Check collection count (for debugging)
 */
export async function getCollectionCount(): Promise<number> {
  try {
    const collection = await getCollection()
    const count = await collection.count()
    console.log(`[Chroma] Collection has ${count} documents`)
    return count
  } catch (error) {
    console.error('[Chroma] Error getting collection count:', error)
    return 0
  }
}

/**
 * Delete collection (for cleanup)
 */
export async function deleteCollection(): Promise<void> {
  const client = getChromaClient()
  
  try {
    await client.deleteCollection({ name: COLLECTION_NAME })
    console.log(`[Chroma] Collection ${COLLECTION_NAME} deleted successfully`)
  } catch (error) {
    console.log(`[Chroma] Collection does not exist or already deleted`)
  }
}