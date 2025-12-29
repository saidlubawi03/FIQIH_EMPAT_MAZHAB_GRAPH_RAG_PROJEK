export interface GraphNode {
  id: string
  label: string
  type: 'Chunk' | 'Mazhab' | 'Bab' | 'Jilid' | 'Halaman'
  properties: Record<string, any>
}

export interface GraphLink {
  source: string
  target: string
  type: string
  label?: string
}

export interface GraphData {
  nodes: GraphNode[]
  links: GraphLink[]
}

/**
 * Transform Neo4j subgraph data into D3-compatible format
 */
export function transformSubgraphToD3Format(subgraph: {
  nodes: any[]
  relationships: any[]
}): GraphData {
  const graphNodes: GraphNode[] = []
  const graphLinks: GraphLink[] = []

  // Transform nodes
  for (const node of subgraph.nodes) {
    const labels = node.labels || []
    const nodeType = labels[0] as GraphNode['type']
    const properties = node.properties || {}

    let displayLabel = ''

    switch (nodeType) {
      case 'Chunk':
        displayLabel = `Chunk ${properties.chunk_id?.substring(0, 8) || ''}`
        break
      case 'Mazhab':
        displayLabel = properties.nama || 'Mazhab'
        break
      case 'Bab':
        displayLabel = properties.nama?.substring(0, 30) || 'Bab'
        break
      case 'Jilid':
        displayLabel = `Jilid ${properties.nomor || ''}`
        break
      case 'Halaman':
        displayLabel = `Hal ${properties.nomor || ''}`
        break
      default:
        displayLabel = nodeType
    }

    graphNodes.push({
      id: node.id,
      label: displayLabel,
      type: nodeType,
      properties,
    })
  }

  // Transform relationships
  for (const rel of subgraph.relationships) {
    graphLinks.push({
      source: rel.startNodeId,
      target: rel.endNodeId,
      type: rel.type,
      label: rel.type,
    })
  }

  console.log(`[GraphVisualizer] Transformed to D3 format: ${graphNodes.length} nodes, ${graphLinks.length} links`)

  return { nodes: graphNodes, links: graphLinks }
}

/**
 * Build graph data from chunk metadata (legacy approach)
 */
export function buildGraphFromChunks(
  chunks: Array<{
    chunk_id: string
    text: string
    mazhab: string
    bab: string
    jilid: number | string
    halaman: number | string
  }>
): GraphData {
  const nodes: GraphNode[] = []
  const links: GraphLink[] = []
  const nodeIds = new Set<string>()

  // Create nodes for each unique entity
  const mazhabSet = new Set<string>()
  const babSet = new Set<string>()
  const jilidSet = new Set<string | number>()
  const halamanSet = new Set<string | number>()

  for (const chunk of chunks) {
    // Chunk node
    if (!nodeIds.has(chunk.chunk_id)) {
      nodes.push({
        id: chunk.chunk_id,
        label: `Chunk ${chunk.chunk_id.substring(0, 8)}`,
        type: 'Chunk',
        properties: { chunk_id: chunk.chunk_id, text: chunk.text.substring(0, 100) },
      })
      nodeIds.add(chunk.chunk_id)
    }

    // Mazhab node
    const mazhabId = `mazhab_${chunk.mazhab}`
    if (!nodeIds.has(mazhabId)) {
      nodes.push({
        id: mazhabId,
        label: chunk.mazhab,
        type: 'Mazhab',
        properties: { nama: chunk.mazhab },
      })
      nodeIds.add(mazhabId)
    }
    links.push({
      source: chunk.chunk_id,
      target: mazhabId,
      type: 'BERMAZHAB',
      label: 'BERMAZHAB',
    })

    // Bab node
    const babId = `bab_${chunk.bab}`
    if (!nodeIds.has(babId)) {
      nodes.push({
        id: babId,
        label: chunk.bab.substring(0, 30),
        type: 'Bab',
        properties: { nama: chunk.bab },
      })
      nodeIds.add(babId)
    }
    links.push({
      source: babId,
      target: chunk.chunk_id,
      type: 'MEMILIKI_CHUNK',
      label: 'MEMILIKI_CHUNK',
    })

    // Jilid node
    const jilidId = `jilid_${chunk.jilid}`
    if (!nodeIds.has(jilidId)) {
      nodes.push({
        id: jilidId,
        label: `Jilid ${chunk.jilid}`,
        type: 'Jilid',
        properties: { nomor: chunk.jilid },
      })
      nodeIds.add(jilidId)
    }
    links.push({
      source: jilidId,
      target: babId,
      type: 'MEMILIKI_BAB',
      label: 'MEMILIKI_BAB',
    })

    // Halaman node
    const halamanId = `halaman_${chunk.halaman}`
    if (!nodeIds.has(halamanId)) {
      nodes.push({
        id: halamanId,
        label: `Hal ${chunk.halaman}`,
        type: 'Halaman',
        properties: { nomor: chunk.halaman },
      })
      nodeIds.add(halamanId)
    }
    links.push({
      source: chunk.chunk_id,
      target: halamanId,
      type: 'DI_HALAMAN',
      label: 'DI_HALAMAN',
    })
  }

  console.log(`[GraphVisualizer] Built graph from chunks: ${nodes.length} nodes, ${links.length} links`)

  return { nodes, links }
}