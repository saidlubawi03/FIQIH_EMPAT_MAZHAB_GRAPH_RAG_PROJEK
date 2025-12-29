'use client'

import { useEffect, useRef, useState } from 'react'
import { Book, Loader2, ZoomIn, ZoomOut, Maximize2, Network } from 'lucide-react'
import * as d3 from 'd3'

interface GraphViewerProps {
  chunkIds: string[]
}

interface GraphNode {
  id: string
  label: string
  type: 'Chunk' | 'Mazhab' | 'Bab' | 'Jilid' | 'Halaman'
  x?: number
  y?: number
  fx?: number | null
  fy?: number | null
  properties?: Record<string, any>
}

interface GraphLink {
  source: string | GraphNode
  target: string | GraphNode
  type: string
}

export default function GraphViewer({ chunkIds }: GraphViewerProps) {
  const svgRef = useRef<SVGSVGElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [zoomLevel, setZoomLevel] = useState(1)

  useEffect(() => {
    if (!chunkIds || chunkIds.length === 0 || !svgRef.current) return

    const initializeGraph = async () => {
      setLoading(true)
      setError(null)

      try {
        console.log('[GraphViewer] Fetching graph data for chunks:', chunkIds)
        
        // Fetch graph data from API
        const response = await fetch('/api/graph', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chunkIds }),
        })

        if (!response.ok) {
          throw new Error('Failed to fetch graph data')
        }

        const { nodes, links } = await response.json()

        console.log('[GraphViewer] Received nodes:', nodes.length, 'links:', links.length)

        if (nodes.length === 0) {
          setError('Tidak ada data graph')
          return
        }

        // Render the graph
        renderGraph(nodes, links)
      } catch (err: any) {
        console.error('[GraphViewer] Error:', err)
        setError(err.message || 'Gagal memuat graph')
      } finally {
        setLoading(false)
      }
    }

    initializeGraph()
  }, [chunkIds])

  const renderGraph = (nodes: GraphNode[], links: GraphLink[]) => {
    if (!svgRef.current || !containerRef.current) return

    const svg = d3.select(svgRef.current)
    const width = containerRef.current.clientWidth
    const height = containerRef.current.clientHeight

    // Clear previous graph
    svg.selectAll('*').remove()

    // Create container group
    const g = svg.append('g')

    // Modern color scheme for different node types with gradients
    const colorScheme: Record<string, { from: string; to: string; glow: string }> = {
      Chunk: { from: '#3b82f6', to: '#2563eb', glow: '#3b82f6' },      // Blue
      Mazhab: { from: '#8b5cf6', to: '#7c3aed', glow: '#8b5cf6' },     // Purple
      Bab: { from: '#10b981', to: '#059669', glow: '#10b981' },        // Green
      Jilid: { from: '#f59e0b', to: '#d97706', glow: '#f59e0b' },      // Amber
      Halaman: { from: '#ef4444', to: '#dc2626', glow: '#ef4444' },   // Red
    }

    // Add gradient definitions
    const defs = svg.append('defs')
    
    Object.entries(colorScheme).forEach(([type, colors]) => {
      const gradient = defs.append('radialGradient')
        .attr('id', `gradient-${type}`)
      
      gradient.append('stop')
        .attr('offset', '0%')
        .attr('stop-color', colors.from)
      
      gradient.append('stop')
        .attr('offset', '100%')
        .attr('stop-color', colors.to)
      
      // Add glow filter
      const filter = defs.append('filter')
        .attr('id', `glow-${type}`)
        .attr('x', '-50%')
        .attr('y', '-50%')
        .attr('width', '200%')
        .attr('height', '200%')
      
      filter.append('feGaussianBlur')
        .attr('stdDeviation', '3')
        .attr('result', 'coloredBlur')
      
      const feMerge = filter.append('feMerge')
      feMerge.append('feMergeNode').attr('in', 'coloredBlur')
      feMerge.append('feMergeNode').attr('in', 'SourceGraphic')
    })

    // Create force simulation
    const simulation = d3.forceSimulation(nodes as any)
      .force('link', d3.forceLink(links).id((d: any) => d.id).distance(150))
      .force('charge', d3.forceManyBody().strength(-500))
      .force('center', d3.forceCenter(width / 2, height / 2))
      .force('collision', d3.forceCollide().radius(60))

    // Add zoom behavior
    const zoom = d3.zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.2, 4])
      .on('zoom', (event) => {
        g.attr('transform', event.transform)
        setZoomLevel(event.transform.k)
      })

    svg.call(zoom as any)

    // Create arrow markers for directed edges
    defs.selectAll('marker')
      .data(['BERMAZHAB', 'DI_HALAMAN', 'MEMILIKI_CHUNK', 'MEMILIKI_BAB'])
      .enter().append('marker')
      .attr('id', d => `arrow-${d}`)
      .attr('viewBox', '0 -5 10 10')
      .attr('refX', 38)
      .attr('refY', 0)
      .attr('markerWidth', 6)
      .attr('markerHeight', 6)
      .attr('orient', 'auto')
      .append('path')
      .attr('d', 'M0,-5L10,0L0,5')
      .attr('fill', '#64748b')
      .attr('opacity', 0.6)

    // Create links with gradient
    const link = g.append('g')
      .selectAll('line')
      .data(links)
      .enter()
      .append('line')
      .attr('stroke', '#64748b')
      .attr('stroke-width', 2)
      .attr('stroke-opacity', 0.4)
      .attr('marker-end', (d: any) => `url(#arrow-${d.type})`)
      .style('filter', 'drop-shadow(0 0 3px rgba(100, 116, 139, 0.5))')

    // Create nodes
    const node = g.append('g')
      .selectAll('g')
      .data(nodes)
      .enter()
      .append('g')
      .attr('cursor', 'pointer')
      .call(d3.drag<SVGGElement, GraphNode>()
        .on('start', (event, d) => {
          if (!event.active) simulation.alphaTarget(0.3).restart()
          d.fx = d.x
          d.fy = d.y
        })
        .on('drag', (event, d) => {
          d.fx = event.x
          d.fy = event.y
        })
        .on('end', (event, d) => {
          if (!event.active) simulation.alphaTarget(0)
          d.fx = null
          d.fy = null
        }) as any
      )

    // Add circles to nodes with gradient and glow
    node.append('circle')
      .attr('r', d => d.type === 'Chunk' ? 32 : 28)
      .attr('fill', d => `url(#gradient-${d.type})`)
      .attr('stroke', d => colorScheme[d.type]?.glow || '#64748b')
      .attr('stroke-width', 2)
      .style('filter', d => `url(#glow-${d.type})`)
      .style('transition', 'all 0.3s ease')
      .on('mouseenter', function(this: SVGCircleElement, event: any, d: GraphNode) {
        d3.select(this)
          .transition()
          .duration(200)
          .attr('r', d.type === 'Chunk' ? 36 : 32)
          .attr('stroke-width', 3)
      })
      .on('mouseleave', function(this: SVGCircleElement, event: any, d: GraphNode) {
        d3.select(this)
          .transition()
          .duration(200)
          .attr('r', d.type === 'Chunk' ? 32 : 28)
          .attr('stroke-width', 2)
      })

    // Add labels to nodes
    node.append('text')
      .text(d => d.label)
      .attr('text-anchor', 'middle')
      .attr('dy', 48)
      .attr('font-size', '13px')
      .attr('font-weight', '600')
      .attr('fill', '#e2e8f0')
      .attr('filter', 'drop-shadow(0 2px 4px rgba(0,0,0,0.5))')
      .style('pointer-events', 'none')
      .style('user-select', 'none')

    // Add type badge
    node.append('text')
      .text(d => d.type)
      .attr('text-anchor', 'middle')
      .attr('dy', 5)
      .attr('font-size', '10px')
      .attr('font-weight', '600')
      .attr('fill', '#ffffff')
      .style('pointer-events', 'none')
      .style('user-select', 'none')

    // Add tooltips
    node.append('title')
      .text(d => {
        let tooltip = `${d.type}: ${d.label}`
        if (d.properties) {
          if (d.properties.bab) tooltip += `\nBab: ${d.properties.bab}`
          if (d.properties.mazhab) tooltip += `\nMazhab: ${d.properties.mazhab}`
          if (d.properties.jilid) tooltip += `\nJilid: ${d.properties.jilid}`
          if (d.properties.halaman) tooltip += `\nHalaman: ${d.properties.halaman}`
        }
        return tooltip
      })

    // Update positions on simulation tick
    simulation.on('tick', () => {
      link
        .attr('x1', (d: any) => d.source.x)
        .attr('y1', (d: any) => d.source.y)
        .attr('x2', (d: any) => d.target.x)
        .attr('y2', (d: any) => d.target.y)

      node.attr('transform', d => `translate(${d.x},${d.y})`)
    })

    // Auto-fit to screen after simulation stabilizes
    simulation.on('end', () => {
      const bounds = g.node()?.getBBox()
      if (bounds && bounds.width > 0 && bounds.height > 0) {
        const fullWidth = bounds.width
        const fullHeight = bounds.height
        const midX = bounds.x + fullWidth / 2
        const midY = bounds.y + fullHeight / 2

        const scale = 0.85 / Math.max(fullWidth / width, fullHeight / height)
        const translate = [width / 2 - scale * midX, height / 2 - scale * midY]

        svg.transition()
          .duration(750)
          .call(
            zoom.transform as any,
            d3.zoomIdentity.translate(translate[0], translate[1]).scale(scale)
          )
      }
    })
  }

  const handleZoomIn = () => {
    if (svgRef.current) {
      const svg = d3.select(svgRef.current)
      svg.transition().call(d3.zoom<SVGSVGElement, unknown>().scaleBy as any, 1.3)
    }
  }

  const handleZoomOut = () => {
    if (svgRef.current) {
      const svg = d3.select(svgRef.current)
      svg.transition().call(d3.zoom<SVGSVGElement, unknown>().scaleBy as any, 0.7)
    }
  }

  const handleReset = () => {
    if (svgRef.current) {
      const svg = d3.select(svgRef.current)
      svg.transition().call(d3.zoom<SVGSVGElement, unknown>().transform as any, d3.zoomIdentity)
    }
  }

  return (
    <div ref={containerRef} className="w-full h-full p-6 relative">
      <div className="h-full bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 rounded-2xl border border-slate-700/50 overflow-hidden relative shadow-2xl">
        {loading && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-900/90 backdrop-blur-sm z-10">
            <div className="text-center">
              <div className="relative">
                <Loader2 className="w-12 h-12 text-emerald-400 animate-spin mx-auto mb-3" />
                <div className="absolute inset-0 w-12 h-12 bg-emerald-500/20 rounded-full blur-xl animate-pulse mx-auto"></div>
              </div>
              <p className="text-slate-300 text-sm font-medium">Memuat graph...</p>
              <p className="text-slate-500 text-xs mt-1">Sedang memproses data</p>
            </div>
          </div>
        )}

        {error && (
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="text-center">
              <div className="inline-flex items-center justify-center w-16 h-16 bg-red-500/10 rounded-full mb-4 ring-2 ring-red-500/20">
                <Book className="w-8 h-8 text-red-400" />
              </div>
              <p className="text-red-400 text-sm font-medium">{error}</p>
            </div>
          </div>
        )}

        {!chunkIds || chunkIds.length === 0 ? (
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="text-center max-w-md mx-auto px-6">
              <div className="relative inline-flex items-center justify-center w-20 h-20 mb-6">
                <div className="absolute inset-0 bg-gradient-to-br from-emerald-500 to-cyan-500 rounded-full opacity-20 blur-2xl animate-pulse"></div>
                <div className="relative w-20 h-20 bg-gradient-to-br from-emerald-500/10 to-cyan-500/10 rounded-full flex items-center justify-center ring-2 ring-emerald-500/20">
                  <Network className="w-10 h-10 text-emerald-400" />
                </div>
              </div>
              <p className="text-slate-200 font-semibold text-lg mb-2">Knowledge Graph Visualization</p>
              <p className="text-slate-400 text-sm leading-relaxed">
                Tanyakan sesuatu untuk melihat visualisasi knowledge graph yang interaktif
              </p>
            </div>
          </div>
        ) : (
          <>
            <svg
              ref={svgRef}
              className="w-full h-full"
              style={{ display: loading || error ? 'none' : 'block' }}
            />

            {/* Zoom Controls */}
            {!loading && !error && chunkIds.length > 0 && (
              <div className="absolute top-4 right-4 flex flex-col gap-2 bg-slate-800/90 backdrop-blur-xl rounded-xl shadow-2xl p-2 border border-slate-700/50">
                <button
                  onClick={handleZoomIn}
                  className="p-3 hover:bg-emerald-500/10 rounded-lg transition-all group"
                  title="Zoom In"
                >
                  <ZoomIn className="w-5 h-5 text-slate-400 group-hover:text-emerald-400 transition-colors" />
                </button>
                <button
                  onClick={handleZoomOut}
                  className="p-3 hover:bg-emerald-500/10 rounded-lg transition-all group"
                  title="Zoom Out"
                >
                  <ZoomOut className="w-5 h-5 text-slate-400 group-hover:text-emerald-400 transition-colors" />
                </button>
                <button
                  onClick={handleReset}
                  className="p-3 hover:bg-emerald-500/10 rounded-lg transition-all group"
                  title="Reset View"
                >
                  <Maximize2 className="w-5 h-5 text-slate-400 group-hover:text-emerald-400 transition-colors" />
                </button>
                <div className="text-center text-xs font-semibold text-emerald-400 mt-1 px-2 py-1 bg-slate-900/50 rounded">
                  {Math.round(zoomLevel * 100)}%
                </div>
              </div>
            )}

            {/* Legend */}
            {!loading && !error && chunkIds.length > 0 && (
              <div className="absolute bottom-4 right-4 bg-slate-800/90 backdrop-blur-xl rounded-xl shadow-2xl p-4 text-xs border border-slate-700/50">
                <p className="font-bold text-slate-200 mb-3 flex items-center gap-2">
                  <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full"></span>
                  Tipe Node
                </p>
                <div className="space-y-2">
                  <div className="flex items-center gap-3 group cursor-default">
                    <div className="w-5 h-5 rounded-full bg-gradient-to-br from-blue-500 to-blue-600 shadow-lg shadow-blue-500/30 group-hover:scale-110 transition-transform"></div>
                    <span className="text-slate-300">Chunk Teks</span>
                  </div>
                  <div className="flex items-center gap-3 group cursor-default">
                    <div className="w-5 h-5 rounded-full bg-gradient-to-br from-purple-500 to-purple-600 shadow-lg shadow-purple-500/30 group-hover:scale-110 transition-transform"></div>
                    <span className="text-slate-300">Mazhab</span>
                  </div>
                  <div className="flex items-center gap-3 group cursor-default">
                    <div className="w-5 h-5 rounded-full bg-gradient-to-br from-green-500 to-green-600 shadow-lg shadow-green-500/30 group-hover:scale-110 transition-transform"></div>
                    <span className="text-slate-300">Bab</span>
                  </div>
                  <div className="flex items-center gap-3 group cursor-default">
                    <div className="w-5 h-5 rounded-full bg-gradient-to-br from-amber-500 to-amber-600 shadow-lg shadow-amber-500/30 group-hover:scale-110 transition-transform"></div>
                    <span className="text-slate-300">Jilid</span>
                  </div>
                  <div className="flex items-center gap-3 group cursor-default">
                    <div className="w-5 h-5 rounded-full bg-gradient-to-br from-red-500 to-red-600 shadow-lg shadow-red-500/30 group-hover:scale-110 transition-transform"></div>
                    <span className="text-slate-300">Halaman</span>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}