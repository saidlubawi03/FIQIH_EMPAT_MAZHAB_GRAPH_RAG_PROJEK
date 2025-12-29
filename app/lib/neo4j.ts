import neo4j, { Driver, Session } from 'neo4j-driver'

let driver: Driver | null = null

/**
 * Get Neo4j driver instance (singleton)
 */
export function getNeo4jDriver(): Driver {
  if (!driver) {
    const uri = process.env.NEO4J_URI
    const username = process.env.NEO4J_USERNAME || 'neo4j'
    const password = process.env.NEO4J_PASSWORD

    if (!uri) {
      throw new Error('NEO4J_URI is not set in environment variables')
    }

    if (!password) {
      throw new Error('NEO4J_PASSWORD is not set in environment variables')
    }

    console.log(`[Neo4j] Connecting to: ${uri}`)

    const config: any = {
      maxConnectionLifetime: 3 * 60 * 60 * 1000,
      maxConnectionPoolSize: 50,
      connectionAcquisitionTimeout: 2 * 60 * 1000,
    }

    if (!uri.includes('+s://') && !uri.includes('+ssc://')) {
      config.encrypted = 'ENCRYPTION_OFF'
    }

    driver = neo4j.driver(uri, neo4j.auth.basic(username, password), config)
  }

  return driver
}

export function getNeo4jSession(): Session {
  const driver = getNeo4jDriver()
  return driver.session()
}

export async function closeNeo4jDriver(): Promise<void> {
  if (driver) {
    await driver.close()
    driver = null
  }
}

export async function testNeo4jConnection(): Promise<boolean> {
  const session = getNeo4jSession()
  
  try {
    const result = await session.run('RETURN 1 AS test')
    const value = result.records[0].get('test')
    console.log(`[Neo4j] Connection successful, test value: ${value}`)
    return true
  } catch (error) {
    console.error('[Neo4j] Connection failed:', error)
    return false
  } finally {
    await session.close()
  }
}

export async function executeCypher(
  query: string,
  params: Record<string, any> = {}
): Promise<any[]> {
  const session = getNeo4jSession()
  
  try {
    const result = await session.run(query, params)
    return result.records.map(record => record.toObject())
  } catch (error) {
    console.error('[Neo4j] Query execution failed:', error)
    throw error
  } finally {
    await session.close()
  }
}

// ==================== MAZHAB FILTERING ====================

export interface MazhabFilterParams {
  mazhab_list?: string[]
  bab_keyword?: string
  jilid?: number
  halaman?: number
}

export interface ChunkWithMetadata {
  chunk_id: string
  text: string
  bab: string
  jilid: number | string
  halaman: number | string
  mazhab: string
  bab_nama?: string
  jilid_nomor?: number
  halaman_nomor?: number
}

/**
 * ============ UPDATED: RELAXED FILTERING FOR BETTER RETRIEVAL ============
 */
export async function fetchChunksWithMazhabFilter(
  filter: MazhabFilterParams
): Promise<ChunkWithMetadata[]> {
  const session = getNeo4jSession()
  
  try {
    const whereClauses: string[] = []
    const params: Record<string, any> = {}

    // Filter by mazhab list
    if (filter.mazhab_list && filter.mazhab_list.length > 0) {
      whereClauses.push('m.nama IN $mazhab_list')
      params.mazhab_list = filter.mazhab_list
    }

    // Filter by jilid
    if (filter.jilid !== undefined && filter.jilid !== null) {
      whereClauses.push('c.jilid = $jilid')
      params.jilid = filter.jilid
    }

    // Filter by halaman
    if (filter.halaman !== undefined && filter.halaman !== null) {
      whereClauses.push('c.halaman = $halaman')
      params.halaman = filter.halaman
    }

    // ============ FIX: RELAXED KEYWORD FILTERING ============
    if (filter.bab_keyword) {
      const keywords = filter.bab_keyword.toLowerCase().trim().split(/\s+/)
      const keywordConditions: string[] = []
      
      keywords.forEach((keyword, idx) => {
        params[`keyword_${idx}`] = keyword
        keywordConditions.push(
          `(toLower(c.bab) CONTAINS $keyword_${idx} OR toLower(c.text) CONTAINS $keyword_${idx})`
        )
      })
      
      if (keywordConditions.length > 0) {
        whereClauses.push(`(${keywordConditions.join(' OR ')})`)
      }
      
      console.log(`[Neo4j] Keyword filtering: "${filter.bab_keyword}" → keywords: [${keywords.join(', ')}]`)
    }

    const whereClause = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : ''

    // ============ INCREASED LIMIT: 100 → 200 ============
    const query = `
      MATCH (c:Chunk)-[:BERMAZHAB]->(m:Mazhab)
      ${whereClause}
      
      OPTIONAL MATCH (c)-[:DI_HALAMAN]->(h:Halaman)
      OPTIONAL MATCH (b:Bab)-[:MEMILIKI_CHUNK]->(c)
      OPTIONAL MATCH (j:Jilid)-[:MEMILIKI_BAB]->(b)
      
      RETURN c.chunk_id AS chunk_id,
             c.text AS text,
             c.bab AS bab,
             c.jilid AS jilid,
             c.halaman AS halaman,
             m.nama AS mazhab,
             b.nama AS bab_nama,
             j.nomor AS jilid_nomor,
             h.nomor AS halaman_nomor
      LIMIT 200
    `

    console.log('[Neo4j] Executing mazhab filter query:', { filter, whereClause })

    const result = await session.run(query, params)
    const chunks: ChunkWithMetadata[] = result.records.map(record => ({
      chunk_id: record.get('chunk_id'),
      text: record.get('text'),
      bab: record.get('bab'),
      jilid: record.get('jilid'),
      halaman: record.get('halaman'),
      mazhab: record.get('mazhab'),
      bab_nama: record.get('bab_nama'),
      jilid_nomor: record.get('jilid_nomor'),
      halaman_nomor: record.get('halaman_nomor'),
    }))

    // ============ DIAGNOSTIC LOG ============
    const distribution: Record<string, number> = {}
    chunks.forEach(chunk => {
      distribution[chunk.mazhab] = (distribution[chunk.mazhab] || 0) + 1
    })
    
    console.log(`[Neo4j] Found ${chunks.length} chunks with filter`)
    console.log('[Neo4j] Distribution per mazhab:', distribution)

    return chunks
  } catch (error) {
    console.error('[Neo4j] Error in fetchChunksWithMazhabFilter:', error)
    throw error
  } finally {
    await session.close()
  }
}

export async function fetchGraphContextForChunks(
  chunkIds: string[]
): Promise<ChunkWithMetadata[]> {
  if (chunkIds.length === 0) return []

  const query = `
    MATCH (c:Chunk)
    WHERE c.chunk_id IN $chunkIds
    
    OPTIONAL MATCH (c)-[:BERMAZHAB]->(m:Mazhab)
    OPTIONAL MATCH (c)-[:DI_HALAMAN]->(h:Halaman)
    OPTIONAL MATCH (b:Bab)-[:MEMILIKI_CHUNK]->(c)
    OPTIONAL MATCH (j:Jilid)-[:MEMILIKI_BAB]->(b)
    
    RETURN c.chunk_id AS chunk_id,
           c.text AS text,
           c.bab AS bab,
           c.jilid AS jilid,
           c.halaman AS halaman,
           m.nama AS mazhab,
           b.nama AS bab_nama,
           j.nomor AS jilid_nomor,
           h.nomor AS halaman_nomor
  `

  const results = await executeCypher(query, { chunkIds })
  
  return results.map(record => ({
    chunk_id: record.chunk_id,
    text: record.text,
    bab: record.bab,
    jilid: record.jilid,
    halaman: record.halaman,
    mazhab: record.mazhab,
    bab_nama: record.bab_nama,
    jilid_nomor: record.jilid_nomor,
    halaman_nomor: record.halaman_nomor,
  }))
}

export async function fetchSubgraphForChunks(
  chunkIds: string[]
): Promise<{ nodes: any[]; relationships: any[] }> {
  if (chunkIds.length === 0) {
    return { nodes: [], relationships: [] }
  }

  const session = getNeo4jSession()

  try {
    const query = `
      MATCH (c:Chunk)
      WHERE c.chunk_id IN $chunkIds
      
      OPTIONAL MATCH (c)-[r1:BERMAZHAB]->(m:Mazhab)
      OPTIONAL MATCH (c)-[r2:DI_HALAMAN]->(h:Halaman)
      OPTIONAL MATCH (b:Bab)-[r3:MEMILIKI_CHUNK]->(c)
      OPTIONAL MATCH (j:Jilid)-[r4:MEMILIKI_BAB]->(b)
      
      RETURN c, m, h, b, j,
             r1, r2, r3, r4
    `

    const result = await session.run(query, { chunkIds })

    const nodesMap = new Map<string, any>()
    const relationshipsMap = new Map<string, any>()

    for (const record of result.records) {
      const nodeKeys = ['c', 'm', 'h', 'b', 'j']
      for (const key of nodeKeys) {
        const node = record.get(key)
        if (node) {
          const nodeId = node.identity?.toString() || node.elementId?.toString()
          if (nodeId && !nodesMap.has(nodeId)) {
            nodesMap.set(nodeId, {
              id: nodeId,
              labels: node.labels || [],
              properties: node.properties || {},
            })
          }
        }
      }

      const relKeys = ['r1', 'r2', 'r3', 'r4']
      for (const key of relKeys) {
        const rel = record.get(key)
        if (rel) {
          const relId = rel.identity?.toString() || rel.elementId?.toString()
          if (relId && !relationshipsMap.has(relId)) {
            relationshipsMap.set(relId, {
              id: relId,
              type: rel.type,
              startNodeId: rel.start?.toString() || rel.startNodeElementId?.toString(),
              endNodeId: rel.end?.toString() || rel.endNodeElementId?.toString(),
              properties: rel.properties || {},
            })
          }
        }
      }
    }

    return {
      nodes: Array.from(nodesMap.values()),
      relationships: Array.from(relationshipsMap.values()),
    }
  } catch (error) {
    console.error('[Neo4j] Error fetching subgraph:', error)
    return { nodes: [], relationships: [] }
  } finally {
    await session.close()
  }
}