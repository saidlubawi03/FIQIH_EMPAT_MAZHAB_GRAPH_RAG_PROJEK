import { NextRequest, NextResponse } from 'next/server'
import { executeCypher } from '@/app/lib/neo4j'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

interface GraphNode {
  id: string
  label: string
  type: 'Chunk' | 'Mazhab' | 'Bab' | 'Jilid' | 'Halaman'
  properties: Record<string, any>
}

interface GraphLink {
  source: string
  target: string
  type: string
}

/**
 * POST /api/graph
 * Body: { chunkIds: string[] }
 * Returns: { nodes: GraphNode[], links: GraphLink[] }
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { chunkIds } = body

    if (!chunkIds || !Array.isArray(chunkIds) || chunkIds.length === 0) {
      return NextResponse.json(
        { error: 'chunkIds array is required and must not be empty' },
        { status: 400 }
      )
    }

    console.log('[API /graph] Fetching graph for chunks:', chunkIds)

    // Query untuk mendapatkan subgraph lengkap
    const query = `
      MATCH (c:Chunk)
      WHERE c.chunk_id IN $chunkIds
      
      // Get relationships
      OPTIONAL MATCH (c)-[r1:BERMAZHAB]->(m:Mazhab)
      OPTIONAL MATCH (c)-[r2:DI_HALAMAN]->(h:Halaman)
      OPTIONAL MATCH (b:Bab)-[r3:MEMILIKI_CHUNK]->(c)
      OPTIONAL MATCH (j:Jilid)-[r4:MEMILIKI_BAB]->(b)
      
      // Return everything
      RETURN c, m, h, b, j,
             r1, r2, r3, r4
    `

    const results = await executeCypher(query, { chunkIds })

    const nodesMap = new Map<string, GraphNode>()
    const linksSet = new Set<string>()
    const links: GraphLink[] = []

    // Process results
    for (const record of results) {
      // Process Chunk
      if (record.c) {
        const node = record.c
        const nodeId = node.identity?.toString() || node.elementId || `chunk_${node.properties.chunk_id}`
        
        if (!nodesMap.has(nodeId)) {
          nodesMap.set(nodeId, {
            id: nodeId,
            label: node.properties.chunk_id?.substring(0, 10) || 'Chunk',
            type: 'Chunk',
            properties: node.properties,
          })
        }
      }

      // Process Mazhab
      if (record.m) {
        const node = record.m
        const nodeId = node.identity?.toString() || node.elementId || `mazhab_${node.properties.nama}`
        
        if (!nodesMap.has(nodeId)) {
          nodesMap.set(nodeId, {
            id: nodeId,
            label: node.properties.nama || 'Mazhab',
            type: 'Mazhab',
            properties: node.properties,
          })
        }

        // Add relationship Chunk -> Mazhab
        if (record.c && record.r1) {
          const chunkId = record.c.identity?.toString() || record.c.elementId || `chunk_${record.c.properties.chunk_id}`
          const linkId = `${chunkId}-BERMAZHAB-${nodeId}`
          
          if (!linksSet.has(linkId)) {
            links.push({
              source: chunkId,
              target: nodeId,
              type: 'BERMAZHAB',
            })
            linksSet.add(linkId)
          }
        }
      }

      // Process Halaman
      if (record.h) {
        const node = record.h
        const nodeId = node.identity?.toString() || node.elementId || `halaman_${node.properties.jilid}_${node.properties.nomor}`
        
        if (!nodesMap.has(nodeId)) {
          nodesMap.set(nodeId, {
            id: nodeId,
            label: `Hal. ${node.properties.nomor || ''}`,
            type: 'Halaman',
            properties: node.properties,
          })
        }

        // Add relationship Chunk -> Halaman
        if (record.c && record.r2) {
          const chunkId = record.c.identity?.toString() || record.c.elementId || `chunk_${record.c.properties.chunk_id}`
          const linkId = `${chunkId}-DI_HALAMAN-${nodeId}`
          
          if (!linksSet.has(linkId)) {
            links.push({
              source: chunkId,
              target: nodeId,
              type: 'DI_HALAMAN',
            })
            linksSet.add(linkId)
          }
        }
      }

      // Process Bab
      if (record.b) {
        const node = record.b
        const nodeId = node.identity?.toString() || node.elementId || `bab_${node.properties.id_bab}`
        
        if (!nodesMap.has(nodeId)) {
          const babName = node.properties.nama || 'Bab'
          nodesMap.set(nodeId, {
            id: nodeId,
            label: babName.substring(0, 25) + (babName.length > 25 ? '...' : ''),
            type: 'Bab',
            properties: node.properties,
          })
        }

        // Add relationship Bab -> Chunk
        if (record.c && record.r3) {
          const chunkId = record.c.identity?.toString() || record.c.elementId || `chunk_${record.c.properties.chunk_id}`
          const linkId = `${nodeId}-MEMILIKI_CHUNK-${chunkId}`
          
          if (!linksSet.has(linkId)) {
            links.push({
              source: nodeId,
              target: chunkId,
              type: 'MEMILIKI_CHUNK',
            })
            linksSet.add(linkId)
          }
        }
      }

      // Process Jilid
      if (record.j) {
        const node = record.j
        const nodeId = node.identity?.toString() || node.elementId || `jilid_${node.properties.nomor}`
        
        if (!nodesMap.has(nodeId)) {
          nodesMap.set(nodeId, {
            id: nodeId,
            label: `Jilid ${node.properties.nomor || ''}`,
            type: 'Jilid',
            properties: node.properties,
          })
        }

        // Add relationship Jilid -> Bab
        if (record.b && record.r4) {
          const babId = record.b.identity?.toString() || record.b.elementId || `bab_${record.b.properties.id_bab}`
          const linkId = `${nodeId}-MEMILIKI_BAB-${babId}`
          
          if (!linksSet.has(linkId)) {
            links.push({
              source: nodeId,
              target: babId,
              type: 'MEMILIKI_BAB',
            })
            linksSet.add(linkId)
          }
        }
      }
    }

    const nodes = Array.from(nodesMap.values())

    console.log(`[API /graph] Returning ${nodes.length} nodes and ${links.length} links`)

    return NextResponse.json({ nodes, links }, { status: 200 })
  } catch (error: any) {
    console.error('[API /graph] Error:', error)

    return NextResponse.json(
      {
        error: 'Internal server error',
        message: error.message || 'Unknown error occurred',
      },
      { status: 500 }
    )
  }
}