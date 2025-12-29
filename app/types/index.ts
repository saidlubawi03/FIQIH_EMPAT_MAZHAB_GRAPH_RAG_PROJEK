// app/lib/types/index.ts
// >>> CATATAN PENTING <<<
// Dari screenshot kamu, folder types ada di `app/types`.
// Jadi **file ini sebenarnya harus di `app/types/index.ts`**, bukan di `app/lib/types`.
// Pastikan path-nya benar. Jika `app/types/index.ts` sudah ada, pakailah yang di bawah ini di situ.

// Mode routing mazhab
export type MazhabMode = "single" | "compare" | "general";

// Metadata hasil klasifikasi pertanyaan
export interface MazhabRoutingMeta {
  mazhab_mode: MazhabMode;
  mazhab_list: string[]; // contoh: ["Syafi'i", "Hanafi"]
  bab_keyword: string | null;
  jilid: number | null;
  halaman: number | null;
}

// Metadata chunk (baik dari Neo4j maupun vector DB)
export interface ChunkMetadata {
  chunk_id: string;
  text: string;
  mazhab: string;
  jilid: number;
  bab: string;
  halaman: number;
}

// Hasil vector search
export interface VectorChunk {
  id: string;
  text: string;
  metadata: ChunkMetadata;
  score: number;
}
