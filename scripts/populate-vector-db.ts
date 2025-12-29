/**
 * Script to populate the vector database with chunks from Neo4j
 * Run: npx tsx scripts/populate-vector-db.ts
 */

// Load environment variables from .env.local
import { config } from 'dotenv'
import { resolve } from 'path'

// Load .env.local
const result = config({ path: resolve(process.cwd(), '.env.local') })

if (result.error) {
  console.error('[Error] Failed to load .env.local:', result.error)
  process.exit(1)
}

console.log('[Info] Loaded environment variables from .env.local')
console.log(`[Info] Current working directory: ${process.cwd()}`)

import { executeCypher } from '../app/lib/neo4j'
import { addDocuments, getCollectionCount } from '../app/lib/vector-db'

async function populateVectorDB() {
  console.log('[Populate] Starting vector DB population...')
  
  // Debug: Show env vars
  console.log('[Debug] Environment variables:')
  console.log(`  - NEO4J_URI: ${process.env.NEO4J_URI ? process.env.NEO4J_URI.substring(0, 30) + '...' : 'NOT SET'}`)
  console.log(`  - NEO4J_USERNAME: ${process.env.NEO4J_USERNAME || 'NOT SET'}`)
  console.log(`  - NEO4J_PASSWORD: ${process.env.NEO4J_PASSWORD ? '***SET***' : 'NOT SET'}`)
  console.log(`  - OPENAI_API_KEY: ${process.env.OPENAI_API_KEY ? process.env.OPENAI_API_KEY.substring(0, 15) + '...' : 'NOT SET'}`)
  console.log(`  - CHROMA_HOST: ${process.env.CHROMA_HOST || 'localhost'}`)
  console.log(`  - CHROMA_PORT: ${process.env.CHROMA_PORT || '8000'}`)

  // Check required env vars
  if (!process.env.OPENAI_API_KEY) {
    console.error('[Error] OPENAI_API_KEY is not set!')
    process.exit(1)
  }

  if (!process.env.NEO4J_URI) {
    console.error('[Error] NEO4J_URI is not set!')
    process.exit(1)
  }

  if (!process.env.NEO4J_PASSWORD) {
    console.error('[Error] NEO4J_PASSWORD is not set!')
    process.exit(1)
  }

  try {
    // Check current count
    const currentCount = await getCollectionCount()
    
    if (currentCount > 0) {
      console.log(`[Populate] Collection already has ${currentCount} documents`)
      console.log('[Populate] Continuing to add more documents...')
    }

    // Fetch all chunks from Neo4j
    const query = `
      MATCH (c:Chunk)
      OPTIONAL MATCH (c)-[:BERMAZHAB]->(m:Mazhab)
      RETURN c.chunk_id AS chunk_id,
             c.text AS text,
             c.bab AS bab,
             c.jilid AS jilid,
             c.halaman AS halaman,
             m.nama AS mazhab
      LIMIT 1000
    `

    console.log('[Populate] Fetching chunks from Neo4j...')
    const chunks = await executeCypher(query)
    console.log(`[Populate] Fetched ${chunks.length} chunks from Neo4j`)

    if (chunks.length === 0) {
      console.log('[Populate] No chunks found. Make sure Neo4j has data.')
      return
    }

    // Filter out already added chunks
    const newChunks = chunks.slice(currentCount)
    
    if (newChunks.length === 0) {
      console.log('[Populate] All chunks already added!')
      return
    }

    console.log(`[Populate] Will add ${newChunks.length} new chunks`)

    // Prepare documents for vector DB
    const documents = newChunks.map(chunk => ({
      chunk_id: chunk.chunk_id,
      text: chunk.text || '',
      metadata: {
        bab: chunk.bab || '',
        jilid: String(chunk.jilid || ''),
        halaman: String(chunk.halaman || ''),
        mazhab: chunk.mazhab || '',
      },
    }))

    // Add to vector DB in batches
    const batchSize = 20 // Smaller batch to avoid timeout
    for (let i = 0; i < documents.length; i += batchSize) {
      const batch = documents.slice(i, i + batchSize)
      const batchNum = Math.floor(i / batchSize) + 1
      const totalBatches = Math.ceil(documents.length / batchSize)
      
      console.log(`[Populate] Processing batch ${batchNum}/${totalBatches} (${batch.length} documents)`)
      
      await addDocuments(batch)
    }

    console.log('[Populate] Vector DB population complete!')
    
    // Show final count
    const finalCount = await getCollectionCount()
    console.log(`[Populate] Total documents in collection: ${finalCount}`)
  } catch (error) {
    console.error('[Populate] Error:', error)
    throw error
  }
}

populateVectorDB()
  .then(() => process.exit(0))
  .catch(() => process.exit(1))