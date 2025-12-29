'use client'

import { useState } from 'react'
import GraphViewer from '@/app/components/GraphViewer'
import ChatPanel from '@/app/components/ChatPanel'

export default function Home() {
  const [activeTab, setActiveTab] = useState(0)
  const [chunkIds, setChunkIds] = useState<string[]>([])

  const handleNewAnswer = (ids: string[]) => {
    setChunkIds(ids)
  }

  return (
    <div className="flex flex-col h-screen bg-slate-950 relative overflow-hidden">
      {/* Animated background gradients */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-0 -left-40 w-96 h-96 bg-emerald-500 rounded-full mix-blend-multiply filter blur-3xl opacity-10 animate-blob"></div>
        <div className="absolute top-0 -right-40 w-96 h-96 bg-cyan-500 rounded-full mix-blend-multiply filter blur-3xl opacity-10 animate-blob animation-delay-2000"></div>
        <div className="absolute -bottom-40 left-1/2 w-96 h-96 bg-teal-500 rounded-full mix-blend-multiply filter blur-3xl opacity-10 animate-blob animation-delay-4000"></div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col lg:flex-row overflow-hidden relative z-10">
        {/* Left Pane - Graph Visualization */}
        <div className="w-full lg:w-1/2 border-b lg:border-b-0 lg:border-r border-slate-800/50">
          <GraphViewer chunkIds={chunkIds} />
        </div>

        {/* Right Pane - Chatbot */}
        <div className="w-full lg:w-1/2 flex flex-col">
          <ChatPanel onNewAnswer={handleNewAnswer} />
        </div>
      </div>
    </div>
  )
}