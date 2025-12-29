'use client'

import { Bot, User, Lightbulb } from 'lucide-react'

interface Message {
  role: 'user' | 'bot'
  content: string
  conclusion?: string
}

interface MessageBubbleProps {
  message: Message
}

export default function MessageBubble({ message }: MessageBubbleProps) {
  return (
    <div
      className={`flex gap-3 ${message.role === 'user' ? 'justify-end' : 'justify-start'} animate-fade-in`}
    >
      {/* Bot Avatar - Left side */}
      {message.role === 'bot' && (
        <div className="flex-shrink-0 w-10 h-10 bg-gradient-to-br from-emerald-500/10 to-cyan-500/10 rounded-2xl flex items-center justify-center ring-2 ring-emerald-500/20 shadow-lg">
          <Bot className="w-5 h-5 text-emerald-400" />
        </div>
      )}

      {/* Message Content */}
      <div className="flex flex-col gap-3 max-w-[75%]">
        {/* Main Content */}
        <div
          className={`rounded-3xl px-6 py-4 shadow-2xl backdrop-blur-sm transition-all hover:scale-[1.01] ${
            message.role === 'user'
              ? 'rounded-tr-none bg-gradient-to-br from-emerald-500 via-teal-500 to-cyan-500 text-white shadow-emerald-500/30 border border-emerald-400/20'
              : 'rounded-tl-none bg-slate-800/90 text-slate-100 border border-slate-700/50 shadow-slate-900/50'
          }`}
        >
          <p className="text-[15px] leading-relaxed whitespace-pre-wrap">{message.content}</p>
        </div>

        {/* Conclusion Section - Only for bot messages */}
        {message.role === 'bot' && message.conclusion && (
          <div className="rounded-3xl rounded-tl-none px-6 py-4 bg-gradient-to-br from-amber-500/10 to-orange-500/10 border border-amber-500/30 shadow-xl backdrop-blur-sm transition-all hover:scale-[1.01]">
            <div className="flex items-start gap-3">
              <div className="flex-shrink-0 w-8 h-8 bg-gradient-to-br from-amber-500 to-orange-500 rounded-xl flex items-center justify-center shadow-lg shadow-amber-500/30">
                <Lightbulb className="w-4 h-4 text-white" />
              </div>
              <div className="flex-1">
                <h4 className="text-sm font-semibold text-amber-400 mb-2 flex items-center gap-2">
                  Kesimpulan
                </h4>
                <p className="text-[15px] leading-relaxed text-slate-200 whitespace-pre-wrap">
                  {message.conclusion}
                </p>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* User Avatar - Right side */}
      {message.role === 'user' && (
        <div className="flex-shrink-0 w-10 h-10 bg-gradient-to-br from-slate-700 to-slate-800 rounded-2xl flex items-center justify-center ring-2 ring-slate-600/50 shadow-lg">
          <User className="w-5 h-5 text-slate-400" />
        </div>
      )}
    </div>
  )
}