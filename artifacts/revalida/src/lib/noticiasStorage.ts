export type NoticiaBlockType = "texto" | "imagem" | "video" | "link";

export type NoticiaBlock = {
  id: string;
  type: NoticiaBlockType;
  titulo?: string;
  content: string;
  legenda?: string;
  descricao?: string;
};

export type Noticia = {
  id: string;
  titulo: string;
  resumo: string;
  blocks: NoticiaBlock[];
  publishedAt: string;
  createdAt: string;
  updatedAt: string;
};

const STORAGE_KEY = "revalida.noticias";
const SEEDED_KEY = "revalida.noticias.seeded";

function genId() {
  return typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2, 10);
}

export function listNoticias(): Noticia[] {
  try {
    const data = localStorage.getItem(STORAGE_KEY);
    const list: Noticia[] = data ? JSON.parse(data) : [];
    return list.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  } catch {
    return [];
  }
}

export function getNoticia(id: string): Noticia | undefined {
  return listNoticias().find((n) => n.id === id);
}

export function saveNoticia(n: Noticia) {
  const all = listNoticias();
  const idx = all.findIndex((x) => x.id === n.id);
  n.updatedAt = new Date().toISOString();
  if (idx >= 0) {
    all[idx] = n;
  } else {
    n.createdAt = n.updatedAt;
    if (!n.publishedAt) n.publishedAt = n.updatedAt;
    all.unshift(n);
  }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
}

export function deleteNoticia(id: string) {
  const all = listNoticias().filter((n) => n.id !== id);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
}

export function newNoticia(): Noticia {
  return {
    id: genId(),
    titulo: "",
    resumo: "",
    blocks: [],
    publishedAt: new Date().toISOString(),
    createdAt: "",
    updatedAt: "",
  };
}

export function newNoticiaBlock(type: NoticiaBlockType): NoticiaBlock {
  const base = { id: genId(), type, content: "" };
  if (type === "texto") return { ...base, titulo: "" };
  if (type === "imagem") return { ...base, legenda: "" };
  if (type === "link") return { ...base, titulo: "", descricao: "" };
  return base;
}

export function seedNoticiasIfEmpty() {
  if (localStorage.getItem(SEEDED_KEY) === "1") return;
  if (listNoticias().length > 0) {
    localStorage.setItem(SEEDED_KEY, "1");
    return;
  }
  const now = new Date();
  const seed: Noticia[] = [
    {
      id: genId(),
      titulo: "Edital da 2ª fase do Revalida 2026.1 publicado",
      resumo:
        "INEP divulga calendário oficial e novidades para a próxima edição da prova prática.",
      blocks: [
        {
          id: genId(),
          type: "texto",
          titulo: "Principais datas",
          content:
            "As inscrições estão abertas até 15 de junho. A prova prática acontece nos dias 22 e 23 de agosto, em capitais selecionadas.",
        },
        {
          id: genId(),
          type: "texto",
          titulo: "O que mudou",
          content:
            "O número de estações foi mantido em 10, mas houve atualização no padrão de respostas esperadas em estações de ginecologia e pediatria.",
        },
      ],
      publishedAt: new Date(now.getTime() - 1000 * 60 * 60 * 24 * 2).toISOString(),
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    },
    {
      id: genId(),
      titulo: "Novas estações de Clínica médica disponíveis",
      resumo:
        "Adicionamos 8 novos checklists com casos de cardiologia, pneumologia e endocrinologia.",
      blocks: [
        {
          id: genId(),
          type: "texto",
          content:
            "Acesse a área de treino para encontrar os novos casos. Todos seguem o padrão da banca examinadora e foram revisados por nossa equipe clínica.",
        },
        {
          id: genId(),
          type: "link",
          titulo: "Comece a treinar",
          descricao: "Vá direto para a lista de estações disponíveis",
          content: "/treino",
        },
      ],
      publishedAt: new Date(now.getTime() - 1000 * 60 * 60 * 24 * 7).toISOString(),
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    },
  ];
  localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
  localStorage.setItem(SEEDED_KEY, "1");
}
