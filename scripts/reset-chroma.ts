/**
 * Script to reset (delete) the Chroma collection
 * Run: npx tsx scripts/reset-chroma.ts
 */

// Load environment variables from .env.local
import { config } from 'dotenv'
import { resolve } from 'path'

// Load .env.local
config({ path: resolve(process.cwd(), '.env.local') })

import { deleteCollection, getCollectionCount } from '@/app/lib/vector-db'

async function resetChroma() {
  console.log('[Reset] Checking collection...')
  
  try {
    const count = await getCollectionCount()
    console.log(`[Reset] Collection currently has ${count} documents`)
  } catch (error) {
    console.log('[Reset] Collection does not exist')
  }

  console.log('[Reset] Deleting collection...')
  await deleteCollection()
  console.log('[Reset] Reset complete!')
}

resetChroma()
  .then(() => process.exit(0))
  .catch(() => process.exit(1))