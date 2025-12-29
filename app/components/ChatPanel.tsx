'use client'

import { useState, useRef, useEffect } from 'react'
import { MessageSquare, Send, Loader2, Sparkles, Bot, User } from 'lucide-react'
import MessageBubble from './MessageBubble'

interface Message {
  role: 'user' | 'bot'
  content: string
  conclusion?: string
}

interface ChatPanelProps {
  onNewAnswer: (chunkIds: string[]) => void
}

export default function ChatPanel({ onNewAnswer }: ChatPanelProps) {
  const [messages, setMessages] = useState<Message[]>([
    { role: 'bot', content: 'Halo! Tanyakan sesuatu tentang fiqih empat mazhab.' }
  ])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [isFocused, setIsFocused] = useState(false)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }

  useEffect(() => {
    scrollToBottom()
  }, [messages])

  // Auto-resize textarea
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto'
      textareaRef.current.style.height = Math.min(textareaRef.current.scrollHeight, 200) + 'px'
    }
  }, [input])

  const handleSubmit = async () => {
    if (!input.trim() || loading) return

    const userMessage = input.trim()
    setMessages(prev => [...prev, { role: 'user', content: userMessage }])
    setInput('')
    setLoading(true)

    try {
      const response = await fetch('/api/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: userMessage }),
      })

      if (!response.ok) {
        throw new Error('Failed to get response')
      }

      const data = await response.json()

      setMessages(prev => [...prev, {
        role: 'bot',
        content: data.answer,
        conclusion: data.conclusion // Add conclusion from API if available
      }])

      // Update graph with chunk IDs from usedChunks
      if (data.usedChunks && data.usedChunks.length > 0) {
        const chunkIds = data.usedChunks.map((chunk: any) => chunk.chunk_id)
        onNewAnswer(chunkIds)
      }
    } catch (error) {
      console.error('[ChatPanel] Error:', error)
      setMessages(prev => [...prev, {
        role: 'bot',
        content: 'Maaf, terjadi kesalahan. Silakan coba lagi.'
      }])
    } finally {
      setLoading(false)
    }
  }

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSubmit()
    }
  }

  return (
    <div className="flex flex-col h-full bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 relative overflow-hidden">
      {/* Animated background elements */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-20 left-10 w-72 h-72 bg-emerald-500/5 rounded-full blur-3xl animate-pulse"></div>
        <div className="absolute bottom-20 right-10 w-96 h-96 bg-cyan-500/5 rounded-full blur-3xl animate-pulse animation-delay-2000"></div>
      </div>

      {/* Chat Header */}
      <div className="relative z-10 bg-gradient-to-r from-slate-900/95 via-slate-800/95 to-slate-900/95 backdrop-blur-2xl border-b border-slate-700/50 shadow-2xl">
        <div className="p-8">
          <div className="flex items-start gap-5">
            <div className="relative group">
              <div className="absolute -inset-1 bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-500 rounded-3xl blur opacity-40 group-hover:opacity-60 transition duration-500"></div>
              <div className="relative w-16 h-16 bg-gradient-to-br from-emerald-500 via-teal-500 to-cyan-500 rounded-3xl flex items-center justify-center shadow-2xl shadow-emerald-500/40">
                <MessageSquare className="w-8 h-8 text-white" strokeWidth={2.5} />
              </div>
              <div className="absolute -top-1 -right-1 w-5 h-5 bg-emerald-400 rounded-full animate-pulse shadow-lg shadow-emerald-500/70 ring-4 ring-slate-900"></div>
            </div>
            <div className="flex-1">
              <h1 className="text-2xl font-bold bg-gradient-to-r from-white via-emerald-200 to-cyan-200 bg-clip-text text-transparent mb-2">
                Chatbot Fiqih 4 Mazhab
              </h1>
              <p className="text-base text-slate-400 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-emerald-400" />
                Tanya yang berkaitan dengan fikih empat mazhab
              </p>
              <div className="flex items-center gap-4 mt-3">
                <div className="flex items-center gap-2">
                  <div className="w-2 h-2 bg-emerald-400 rounded-full animate-pulse"></div>
                  <span className="text-xs text-slate-500">Online</span>
                </div>
                <div className="h-3 w-px bg-slate-700"></div>
                <span className="text-xs text-slate-500">{messages.length} pesan</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Messages Area */}
      <div className="relative z-10 flex-1 overflow-y-auto px-8 py-6 space-y-6 scrollbar-thin scrollbar-thumb-slate-700/50 scrollbar-track-transparent hover:scrollbar-thumb-slate-600/50">
        {messages.map((msg, idx) => (
          <div key={idx} className="animate-fade-in">
            <MessageBubble message={msg} />
          </div>
        ))}
        {loading && (
          <div className="flex justify-start animate-fade-in">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 bg-gradient-to-br from-emerald-500/10 to-cyan-500/10 rounded-2xl flex items-center justify-center ring-2 ring-emerald-500/20">
                <Bot className="w-5 h-5 text-emerald-400" />
              </div>
              <div className="bg-slate-800/90 backdrop-blur-md border border-slate-700/50 rounded-3xl rounded-tl-none px-6 py-4 shadow-2xl">
                <div className="flex items-center gap-4">
                  <Loader2 className="w-5 h-5 text-emerald-400 animate-spin" />
                  <div className="flex gap-1.5">
                    <span className="w-2.5 h-2.5 bg-emerald-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }}></span>
                    <span className="w-2.5 h-2.5 bg-emerald-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }}></span>
                    <span className="w-2.5 h-2.5 bg-emerald-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }}></span>
                  </div>
                  <span className="text-sm text-slate-400">Sedang mengetik...</span>
                </div>
              </div>
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Input Area - Enhanced */}
      <div className="relative z-10 p-6 bg-gradient-to-t from-slate-900/98 via-slate-900/95 to-transparent backdrop-blur-2xl border-t border-slate-700/30">
        <div className="max-w-5xl mx-auto">
          {/* Main Input Container */}
          <div className={`relative transition-all duration-500 ${isFocused ? 'scale-[1.01]' : ''}`}>
            {/* Animated border glow */}
            {isFocused && (
              <div className="absolute -inset-[2px] bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-500 rounded-3xl opacity-30 blur-xl animate-pulse"></div>
            )}
            
            {/* Input Box */}
            <div className="relative bg-gradient-to-br from-slate-800/90 to-slate-900/90 backdrop-blur-xl rounded-3xl border border-slate-700/50 shadow-2xl overflow-hidden">
              {/* Top decorative line */}
              <div className="absolute top-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-emerald-500/50 to-transparent"></div>
              
              <div className="flex items-end gap-4 p-5">
                {/* User Avatar */}
                <div className="flex-shrink-0 w-11 h-11 bg-gradient-to-br from-slate-700 to-slate-800 rounded-2xl flex items-center justify-center ring-2 ring-slate-600/50 mb-1">
                  <User className="w-5 h-5 text-slate-400" />
                </div>

                {/* Textarea Container */}
                <div className="flex-1 relative">
                  <textarea
                    ref={textareaRef}
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={handleKeyPress}
                    onFocus={() => setIsFocused(true)}
                    onBlur={() => setIsFocused(false)}
                    placeholder="Ketik pertanyaan tentang fiqih empat mazhab..."
                    rows={1}
                    disabled={loading}
                    className="w-full px-0 py-2 bg-transparent border-0 focus:ring-0 outline-none resize-none text-base text-white placeholder-slate-500 scrollbar-thin scrollbar-thumb-slate-700 scrollbar-track-transparent"
                    style={{ minHeight: '48px', maxHeight: '200px' }}
                  />
                  
                  {/* Character counter */}
                  {input.length > 0 && (
                    <div className="absolute -bottom-5 right-0 text-xs text-slate-600 font-medium">
                      {input.length} karakter
                    </div>
                  )}
                </div>

                {/* Send Button - Enhanced */}
                <button
                  onClick={handleSubmit}
                  disabled={loading || !input.trim()}
                  className="group relative flex-shrink-0 w-12 h-12 bg-gradient-to-br from-emerald-500 via-teal-500 to-cyan-500 rounded-2xl hover:shadow-2xl hover:shadow-emerald-500/50 transition-all duration-300 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:shadow-none overflow-hidden mb-1"
                >
                  {/* Shimmer effect */}
                  <div className="absolute inset-0 -translate-x-full group-hover:translate-x-full transition-transform duration-700 bg-gradient-to-r from-transparent via-white/30 to-transparent"></div>
                  
                  {/* Button content */}
                  <div className="absolute inset-0 flex items-center justify-center">
                    <Send 
                      className={`w-5 h-5 text-white relative z-10 transition-all duration-300 ${
                        loading 
                          ? 'animate-pulse' 
                          : 'group-hover:scale-110 group-hover:translate-x-0.5 group-hover:-translate-y-0.5'
                      }`} 
                      strokeWidth={2.5}
                    />
                  </div>

                  {/* Ripple effect on click */}
                  <div className="absolute inset-0 rounded-2xl bg-white opacity-0 group-active:opacity-20 transition-opacity"></div>
                </button>
              </div>

              {/* Bottom decorative line */}
              <div className="absolute bottom-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-cyan-500/50 to-transparent"></div>
            </div>
          </div>
          
          {/* Hints and Info */}
          <div className="mt-4 flex items-center justify-between text-xs">
            <div className="flex items-center gap-4 text-slate-500">
              <span className="flex items-center gap-1.5">
                <kbd className="px-2.5 py-1 bg-slate-800/80 rounded-lg border border-slate-700/50 font-mono text-[10px] shadow-sm">Enter</kbd>
                <span>untuk kirim</span>
              </span>
              <div className="h-3 w-px bg-slate-800"></div>
              <span className="flex items-center gap-1.5">
                <kbd className="px-2 py-1 bg-slate-800/80 rounded-lg border border-slate-700/50 font-mono text-[10px] shadow-sm">Shift</kbd>
                <span>+</span>
                <kbd className="px-2 py-1 bg-slate-800/80 rounded-lg border border-slate-700/50 font-mono text-[10px] shadow-sm">Enter</kbd>
                <span>untuk baris baru</span>
              </span>
            </div>
            
            <div className="flex items-center gap-2 text-slate-600">
              <Sparkles className="w-3 h-3" />
              <span>AI-Powered</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}