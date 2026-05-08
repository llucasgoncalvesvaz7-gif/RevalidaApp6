// Tipos e helpers puros do módulo de Resumos.
// O armazenamento foi migrado para Supabase; use src/lib/resumosService.ts para CRUD.

export type ResumoBlockType = "titulo" | "texto" | "imagem";

export type ResumoBlock = {
  id: string;
  type: ResumoBlockType;
  content: string;
  alt?: string;
};

export type Resumo = {
  id: string;
  titulo: string;
  area: string;
  subarea: string;
  blocks: ResumoBlock[];
  createdAt: string;
  updatedAt: string;
};

export const RESUMO_AREAS = [
  "Clínica médica",
  "Cirurgia",
  "Pediatria",
  "GO",
  "MFC",
] as const;

function generateId() {
  return typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : Math.random().toString(36).substring(2, 9);
}

export function newResumo(): Resumo {
  return {
    id: generateId(),
    titulo: "",
    area: "Clínica médica",
    subarea: "",
    blocks: [],
    createdAt: "",
    updatedAt: "",
  };
}

export function newBlock(type: ResumoBlockType): ResumoBlock {
  return { id: generateId(), type, content: "" };
}
