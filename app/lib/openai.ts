import OpenAI from 'openai'

let openai: OpenAI | null = null

/**
 * Get OpenAI client instance (singleton)
 */
export function getOpenAIClient(): OpenAI {
  if (!openai) {
    const apiKey = process.env.OPENAI_API_KEY
    
    if (!apiKey) {
      throw new Error('OPENAI_API_KEY is not set in environment variables')
    }

    openai = new OpenAI({ apiKey })
  }

  return openai
}

/**
 * Generate embeddings for text
 */
export async function generateEmbedding(text: string): Promise<number[]> {
  const client = getOpenAIClient()
  const model = process.env.EMBEDDING_MODEL || 'text-embedding-3-small'

  const response = await client.embeddings.create({
    model,
    input: text,
  })

  return response.data[0].embedding
}

/**
 * Generate chat completion
 */
export async function generateChatCompletion(
  messages: Array<{ role: string; content: string }>,
  temperature: number = 0.7
): Promise<string> {
  const client = getOpenAIClient()
  const model = process.env.CHAT_MODEL || 'gpt-4.1'

  const response = await client.chat.completions.create({
    model,
    messages: messages as any,
    temperature,
    max_tokens: 2000,
  })

  return response.choices[0]?.message?.content || ''
}

// ==================== MAZHAB CLASSIFICATION ====================

export interface MazhabClassification {
  mazhab_mode: 'single' | 'compare' | 'general'
  mazhab_list: string[] // ['Syafii'], ['Hanbali', 'Maliki'], atau []
  bab_keyword?: string | null
  jilid?: number | null
  halaman?: number | null
  confidence: number // 0-1
}

/**
 * Classify user query to determine mazhab routing strategy
 */
export async function classifyMazhabQuery(query: string): Promise<MazhabClassification> {
  const prompt = `Analisis pertanyaan pengguna berikut dan tentukan strategi pencarian mazhab.

Pertanyaan: "${query}"

Tugas Anda:
1. Tentukan mode mazhab:
   - "single": Jika user menyebut SATU mazhab spesifik (contoh: "menurut Syafi'i", "pandangan Hanafi", "dalam mazhab Maliki")
   - "compare": Jika user ingin membandingkan beberapa/semua mazhab (contoh: "perbedaan antar mazhab", "bandingkan pendapat empat mazhab")
   - "general": Jika user TIDAK menyebut mazhab sama sekali (pertanyaan umum)

2. Tentukan daftar mazhab - GUNAKAN EJAAN PERSIS INI:
   - "Hanafi" (untuk mazhab Hanafi)
   - "Maliki" (untuk mazhab Maliki)
   - "Syafi'i" (untuk mazhab Syafi'i/Syafii - PAKAI APOSTROF)
   - "Hanbali" (untuk mazhab Hanbali)
   
   Untuk "single": masukkan 1 nama mazhab
   Untuk "compare": masukkan semua mazhab yang relevan (bisa 2, 3, atau 4)
   Untuk "general": kosongkan array []

3. Ekstrak metadata tambahan - WAJIB jika disebutkan:
   - bab_keyword: WAJIB ekstrak kata kunci topik dari pertanyaan
     * Contoh: "tentang wudhu" → "wudhu"
     * Contoh: "fardhu wudhu" → "wudhu"  
     * Contoh: "rukun shalat" → "shalat"
     * Contoh: "zakat fitrah" → "zakat"
     * PENTING: Ambil kata kunci UTAMA dari topik, bukan kata sifat/prefix
   - jilid: nomor jilid jika disebutkan eksplisit (misal: "jilid 2")
   - halaman: nomor halaman jika disebutkan eksplisit (misal: "halaman 45")

4. Berikan confidence score (0-1) seberapa yakin Anda dengan klasifikasi ini.

PENTING:
* Nama mazhab harus persis: "Hanafi", "Maliki", "Syafi'i", "Hanbali"
* KHUSUS untuk Syafi'i: WAJIB pakai apostrof → "Syafi'i" (bukan "Syafii")
* bab_keyword HARUS diisi jika ada topik dalam pertanyaan (wudhu, shalat, zakat, dll)
* Jika user menyebut "4 mazhab" atau "empat mazhab", gunakan mode "compare" dengan semua 4 mazhab
* Jika user bertanya umum tanpa menyebut mazhab, gunakan "general" dengan array kosong

Contoh ekstraksi bab_keyword:
- "Bandingkan pendapat empat mazhab tentang fardhu wudhu?" → bab_keyword: "wudhu"
- "Bagaimana hukum zakat menurut Hanafi?" → bab_keyword: "zakat"
- "Jelaskan rukun shalat dalam mazhab Syafi'i" → bab_keyword: "shalat"
- "Apa pendapat mazhab tentang puasa?" → bab_keyword: "puasa"

Respon HANYA dalam format JSON berikut (tanpa backtick atau teks tambahan):
{
  "mazhab_mode": "single" | "compare" | "general",
  "mazhab_list": ["Syafi'i"] atau ["Hanafi", "Maliki", "Syafi'i", "Hanbali"] atau [],
  "bab_keyword": "wudhu" atau "shalat" atau "zakat" atau null,
  "jilid": 2 atau null,
  "halaman": 45 atau null,
  "confidence": 0.95
}`

  try {
    const messages = [
      { 
        role: 'system', 
        content: 'Anda adalah sistem klasifikasi untuk chatbot fikih 4 mazhab. Anda HANYA mengembalikan JSON tanpa teks tambahan.' 
      },
      { role: 'user', content: prompt },
    ]

    const response = await generateChatCompletion(messages, 0.2)
    
    // Remove markdown code blocks if present
    const cleanedResponse = response.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim()
    
    const classification = JSON.parse(cleanedResponse) as MazhabClassification

    // Validate and set defaults
    if (!['single', 'compare', 'general'].includes(classification.mazhab_mode)) {
      classification.mazhab_mode = 'general'
    }

    if (!Array.isArray(classification.mazhab_list)) {
      classification.mazhab_list = []
    }

    // ============ FIX: NORMALIZE MAZHAB NAMES ============
    // Standardize ejaan untuk match dengan Neo4j database
    if (Array.isArray(classification.mazhab_list)) {
      classification.mazhab_list = classification.mazhab_list.map(mazhab => {
        const lower = mazhab.toLowerCase()
        
        // Syafii/Syafi'i/Shafii → "Syafi'i" (sesuai database)
        if (lower.includes('syafi') || lower.includes('shafi')) {
          return "Syafi'i"
        }
        
        // Normalize lainnya (optional, buat consistency)
        if (lower === 'hanafi') return 'Hanafi'
        if (lower === 'maliki') return 'Maliki'
        if (lower === 'hanbali') return 'Hanbali'
        
        return mazhab
      })
    }

    if (typeof classification.confidence !== 'number') {
      classification.confidence = 0.5
    }

    console.log('[OpenAI] Mazhab classification (normalized):', classification)

    return classification
  } catch (error) {
    console.error('[OpenAI] Error in mazhab classification:', error)
    
    // Fallback to general mode
    return {
      mazhab_mode: 'general',
      mazhab_list: [],
      bab_keyword: null,
      jilid: null,
      halaman: null,
      confidence: 0.3,
    }
  }
}

/**
 * Rewrite query for better retrieval
 */
export async function rewriteQuery(originalQuery: string): Promise<string> {
  const prompt = `Kamu adalah asisten yang membantu menulis ulang pertanyaan pengguna agar lebih mudah dicari di database fikih.

Pertanyaan asli: "${originalQuery}"

Tulis ulang pertanyaan ini menjadi query pencarian yang lebih spesifik dan jelas, dalam bahasa Indonesia. 
Fokus pada konsep kunci dan istilah penting dalam fiqih empat mazhab.
Pertahankan penyebutan nama mazhab jika ada.

Jawab hanya dengan query yang sudah ditulis ulang, tanpa penjelasan tambahan.`

  const messages = [
    { role: 'system', content: 'Kamu adalah asisten pencarian untuk fiqih empat mazhab.' },
    { role: 'user', content: prompt },
  ]

  const rewritten = await generateChatCompletion(messages, 0.3)
  return rewritten.trim()
}

/**
 * Generate answer with mazhab-aware routing
 * ============ FIX 2: ADAPTIVE PROMPTING BASED ON AVAILABLE DATA ============
 */
export async function generateMazhabRoutedAnswer(
  question: string,
  contextChunks: Array<{
    chunk_id: string
    text: string
    mazhab: string
    bab: string
    jilid: number | string
    halaman: number | string
    score: number
  }>,
  classification: MazhabClassification
): Promise<string> {
  // Group chunks by mazhab untuk cek ketersediaan data
  const chunksByMazhab: Record<string, typeof contextChunks> = {}
  
  for (const chunk of contextChunks) {
    const mazhab = chunk.mazhab || 'Unknown'
    if (!chunksByMazhab[mazhab]) {
      chunksByMazhab[mazhab] = []
    }
    chunksByMazhab[mazhab].push(chunk)
  }

  // Deteksi mazhab mana saja yang BENAR-BENAR ada datanya
  const availableMazhabs = Object.keys(chunksByMazhab).filter(m => m !== 'Unknown')
  
  console.log(`[OpenAI] Available mazhabs in context: ${availableMazhabs.join(', ')}`)

  // Build context string based on mode
  let contextString = '=== KONTEKS DARI DATABASE ===\n\n'

  if (classification.mazhab_mode === 'single') {
    // Single mazhab mode - focus on one mazhab
    const targetMazhab = classification.mazhab_list[0]
    const relevantChunks = chunksByMazhab[targetMazhab] || contextChunks
    
    contextString += `Mazhab: ${targetMazhab}\n\n`
    
    for (const chunk of relevantChunks) {
      contextString += `[Referensi: Jilid ${chunk.jilid}, Bab "${chunk.bab}", Halaman ${chunk.halaman}]\n`
      contextString += `${chunk.text}\n\n`
    }
  } else if (classification.mazhab_mode === 'compare') {
    // ============ ADAPTIVE COMPARE MODE - FIX #1 ============
    const defaultOrder = ['Hanbali', "Syafi'i", 'Hanafi', 'Maliki']

    // Cek mazhab mana yang diminta user
    const requestedMazhabs =
      classification.mazhab_list && classification.mazhab_list.length > 0
        ? classification.mazhab_list
        : defaultOrder

    // Filter: hanya mazhab yang requested DAN ada datanya
    const orderedMazhabs = defaultOrder.filter(
      m => requestedMazhabs.includes(m) && availableMazhabs.includes(m)
    )

    console.log(`[OpenAI] Requested mazhabs: ${requestedMazhabs.join(', ')}`)
    console.log(`[OpenAI] Will include in answer: ${orderedMazhabs.join(', ')}`)

    for (const mazhab of orderedMazhabs) {
      const chunks = chunksByMazhab[mazhab]

      contextString += `--- Mazhab ${mazhab} ---\n`

      for (const chunk of chunks) {
        contextString += `[Referensi: Jilid ${chunk.jilid}, Bab "${chunk.bab}", Halaman ${chunk.halaman}]\n`
        contextString += `${chunk.text}\n\n`
      }
    }

    // Tambahkan info mazhab yang tidak ada datanya (untuk transparency)
    const missingMazhabs = requestedMazhabs.filter(m => !availableMazhabs.includes(m))
    if (missingMazhabs.length > 0) {
      contextString += `\n[CATATAN: Data tidak tersedia untuk: ${missingMazhabs.join(', ')}]\n`
    }
  } else {
    // General mode - list all chunks with mazhab labels
    for (const chunk of contextChunks) {
      contextString += `[Mazhab ${chunk.mazhab} | Jilid ${chunk.jilid} | Bab "${chunk.bab}" | Halaman ${chunk.halaman}]\n`
      contextString += `${chunk.text}\n\n`
    }
  }

  // Build prompt based on mode
  let systemPrompt = ''
  let answerInstruction = ''

  if (classification.mazhab_mode === 'single') {
    const mazhab = classification.mazhab_list[0]
    systemPrompt = `Anda adalah ahli fikih mazhab ${mazhab}. Anda menjawab pertanyaan berdasarkan pendapat mazhab ${mazhab} saja.

Tugas Anda:
1. Jawab pertanyaan berdasarkan HANYA konteks dari mazhab ${mazhab} yang diberikan.
2. Jelaskan dengan detail dan jelas.
3. WAJIB sebutkan referensi lengkap: "Jilid X, Bab Y, Halaman Z".
4. Gunakan bahasa Indonesia yang sopan dan mudah dipahami.
5. Jika konteks tidak cukup, katakan dengan jujur.

Jangan menambahkan informasi di luar konteks yang diberikan.`

    answerInstruction = `Berdasarkan konteks di atas, jawab pertanyaan berikut menurut mazhab ${mazhab}:`
  } else if (classification.mazhab_mode === 'compare') {
    // ============ ADAPTIVE SYSTEM PROMPT - FIX #2 ============
    const defaultOrder = ['Hanbali', "Syafi'i", 'Hanafi', 'Maliki']
    const requestedMazhabs =
      classification.mazhab_list && classification.mazhab_list.length > 0
        ? classification.mazhab_list
        : defaultOrder

    // Hanya mazhab yang ada datanya
    const orderedMazhabs = defaultOrder.filter(
      m => requestedMazhabs.includes(m) && availableMazhabs.includes(m)
    )

    // Mazhab yang tidak ada datanya
    const missingMazhabs = requestedMazhabs.filter(m => !availableMazhabs.includes(m))

    systemPrompt = `Anda adalah ahli fikih yang menguasai empat mazhab.

PENTING - Konteks yang tersedia:
* Mazhab dengan data: ${orderedMazhabs.join(', ')}
${missingMazhabs.length > 0 ? `* Mazhab tanpa data: ${missingMazhabs.join(', ')} - JANGAN bahas mazhab ini` : ''}

Tugas Anda:
1. Bandingkan pendapat HANYA mazhab yang ada datanya: ${orderedMazhabs.join(', ')}
2. Format jawaban:

   ${orderedMazhabs.map((m, idx) => `${idx + 1}. Mazhab ${m}:`).join('\n   ')}
   [Jelaskan detail dengan referensi (Jilid X, Bab Y, Halaman Z)]

3. Setelah menjelaskan setiap mazhab, tambahkan bagian "Perbandingan" yang merangkum:
   - Persamaan antar mazhab
   - Perbedaan utama
   - Dalil atau alasan perbedaan (jika ada dalam konteks)

4. ${missingMazhabs.length > 0 ? 
    `JANGAN sebutkan atau bahas ${missingMazhabs.join(', ')} karena tidak ada data dalam konteks.` : 
    'Pastikan semua mazhab yang diminta dijelaskan.'}

5. Gunakan bahasa Indonesia yang sopan dan mudah dipahami.
6. JANGAN menambahkan informasi di luar konteks yang diberikan.`

    answerInstruction = `Berdasarkan konteks di atas, bandingkan pendapat mazhab-mazhab yang tersedia tentang:`
  } else {
    // General mode
    systemPrompt = `Anda adalah ahli fikih yang menguasai keempat mazhab (Hanafi, Maliki, Syafi'i, Hanbali).

Tugas Anda:
1. Jawab pertanyaan berdasarkan konteks yang diberikan.
2. Jika ada perbedaan pendapat antar mazhab, sebutkan dengan jelas.
3. WAJIB sebutkan referensi lengkap: "Jilid X, Bab Y, Halaman Z" dan nama mazhab.
4. Gunakan bahasa Indonesia yang sopan dan mudah dipahami.
5. Jika konteks tidak cukup, katakan dengan jujur.

Jangan menambahkan informasi di luar konteks yang diberikan.`

    answerInstruction = `Berdasarkan konteks di atas, jawab pertanyaan berikut:`
  }

  const userPrompt = `${contextString}

=== PERTANYAAN PENGGUNA ===
${answerInstruction}
${question}`

  const messages = [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: userPrompt },
  ]

  const rawAnswer = await generateChatCompletion(messages, 0.7)

  return rawAnswer.trim()
}