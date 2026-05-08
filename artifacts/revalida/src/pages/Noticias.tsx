import { useEffect, useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Newspaper,
  Calendar,
  ChevronLeft,
  X,
  ExternalLink,
  Image as ImageIcon,
  Video as VideoIcon,
  Link as LinkIcon,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import {
  listNoticias,
  seedNoticiasIfEmpty,
  type Noticia,
  type NoticiaBlock,
} from "@/lib/noticiasStorage";

function formatDateBR(iso: string) {
  if (!iso) return "";
  try {
    return new Intl.DateTimeFormat("pt-BR", {
      day: "2-digit",
      month: "long",
      year: "numeric",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function youTubeEmbedUrl(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.hostname.includes("youtu.be")) {
      const id = u.pathname.slice(1);
      return id ? `https://www.youtube.com/embed/${id}` : null;
    }
    if (u.hostname.includes("youtube.com")) {
      const id = u.searchParams.get("v");
      if (id) return `https://www.youtube.com/embed/${id}`;
      if (u.pathname.startsWith("/embed/")) return url;
    }
  } catch {
    return null;
  }
  return null;
}

export default function Noticias() {
  const [noticias, setNoticias] = useState<Noticia[]>([]);
  const [opened, setOpened] = useState<Noticia | null>(null);

  useEffect(() => {
    seedNoticiasIfEmpty();
    setNoticias(listNoticias());
  }, []);

  return (
    <div className="flex flex-col gap-5">
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="px-1 pt-2"
      >
        <div className="flex items-center gap-2 text-xs uppercase tracking-wider font-bold text-muted-foreground">
          <Newspaper className="w-3.5 h-3.5" /> Notícias
        </div>
        <h1 className="text-3xl font-bold tracking-tight mt-1">Atualizações da plataforma</h1>
        <p className="text-muted-foreground mt-1 font-medium">
          Novidades, conteúdos e informações sobre o Revalida
        </p>
      </motion.div>

      {noticias.length === 0 && (
        <Card className="p-10 flex flex-col items-center justify-center text-center min-h-[280px] border-dashed border-2 bg-card/40 rounded-2xl">
          <div className="w-14 h-14 rounded-2xl bg-primary/10 flex items-center justify-center mb-3">
            <Newspaper className="w-7 h-7 text-primary" />
          </div>
          <h2 className="text-xl font-bold mb-1">Sem novidades no momento</h2>
          <p className="text-sm text-muted-foreground max-w-sm">
            Em breve traremos aqui informações sobre editais, cronogramas e dicas para a prova prática.
          </p>
        </Card>
      )}

      <div className="flex flex-col gap-3">
        {noticias.map((n, i) => (
          <motion.div
            key={n.id}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, delay: i * 0.04 }}
            whileHover={{ y: -2 }}
          >
            <Card
              onClick={() => setOpened(n)}
              className="rounded-2xl border-border/60 bg-card/80 hover:shadow-md transition-all cursor-pointer p-5 flex flex-col gap-2"
            >
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                <Calendar className="w-3 h-3" />
                {formatDateBR(n.publishedAt)}
              </div>
              <h3 className="font-bold text-lg leading-tight">{n.titulo}</h3>
              {n.resumo && (
                <p className="text-sm text-muted-foreground line-clamp-2 leading-relaxed">
                  {n.resumo}
                </p>
              )}
              <div className="flex items-center gap-3 pt-1 text-[11px] text-muted-foreground/80 font-bold">
                <span>{n.blocks.length} bloco{n.blocks.length === 1 ? "" : "s"}</span>
                <span className="ml-auto text-primary">Ler mais →</span>
              </div>
            </Card>
          </motion.div>
        ))}
      </div>

      <AnimatePresence>
        {opened && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => setOpened(null)}
          >
            <motion.div
              initial={{ y: 40, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 40, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-3xl bg-card border border-border/60 rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col max-h-[92vh]"
            >
              <header className="flex items-center justify-between gap-3 p-4 border-b border-border/60 sticky top-0 bg-card/95 backdrop-blur-md z-10">
                <button
                  onClick={() => setOpened(null)}
                  className="p-2 rounded-lg hover:bg-muted transition-colors"
                  aria-label="Fechar"
                >
                  <ChevronLeft className="w-5 h-5 sm:hidden" />
                  <X className="w-5 h-5 hidden sm:block" />
                </button>
                <div className="flex-1 min-w-0">
                  <div className="text-[10px] uppercase tracking-wider font-bold text-muted-foreground">
                    {formatDateBR(opened.publishedAt)}
                  </div>
                  <h2 className="font-bold text-base truncate">{opened.titulo}</h2>
                </div>
              </header>
              <div className="overflow-y-auto p-5 sm:p-7 flex flex-col gap-5">
                {opened.resumo && (
                  <p className="text-base font-medium text-muted-foreground leading-relaxed border-l-4 border-primary/40 pl-4 italic">
                    {opened.resumo}
                  </p>
                )}
                {opened.blocks.map((b) => (
                  <NoticiaBlockView key={b.id} block={b} />
                ))}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function NoticiaBlockView({ block }: { block: NoticiaBlock }) {
  if (block.type === "texto") {
    return (
      <div className="space-y-2">
        {block.titulo && (
          <h3 className="text-lg font-extrabold tracking-tight">{block.titulo}</h3>
        )}
        <p className="text-sm leading-relaxed whitespace-pre-line text-foreground/90">
          {block.content}
        </p>
      </div>
    );
  }
  if (block.type === "imagem") {
    if (!block.content) {
      return (
        <div className="rounded-2xl border border-dashed border-border/60 bg-muted/30 p-8 text-center text-xs text-muted-foreground">
          <ImageIcon className="w-6 h-6 mx-auto mb-2 opacity-60" />
          Imagem não carregada
        </div>
      );
    }
    return (
      <figure className="rounded-2xl overflow-hidden border border-border/60 bg-muted/30">
        <img
          src={block.content}
          alt={block.legenda ?? ""}
          className="w-full max-h-[460px] object-contain bg-black/5"
          onError={(e) => {
            (e.target as HTMLImageElement).style.display = "none";
          }}
        />
        {block.legenda && (
          <figcaption className="text-xs text-center text-muted-foreground p-2 italic">
            {block.legenda}
          </figcaption>
        )}
      </figure>
    );
  }
  if (block.type === "video") {
    const embed = youTubeEmbedUrl(block.content);
    if (!embed) {
      return (
        <div className="rounded-2xl border border-dashed border-border/60 bg-muted/30 p-8 text-center text-xs text-muted-foreground">
          <VideoIcon className="w-6 h-6 mx-auto mb-2 opacity-60" />
          URL de vídeo inválida
        </div>
      );
    }
    return (
      <div className="rounded-2xl overflow-hidden border border-border/60 aspect-video bg-black">
        <iframe
          src={embed}
          title="Vídeo"
          className="w-full h-full"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
        />
      </div>
    );
  }
  if (block.type === "link") {
    return (
      <a
        href={block.content}
        target="_blank"
        rel="noopener noreferrer"
        className="block rounded-2xl border border-border/60 bg-gradient-to-br from-primary/5 to-transparent backdrop-blur-sm p-4 hover:border-primary/40 hover:shadow-md transition-all"
      >
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <LinkIcon className="w-4 h-4" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="font-bold text-sm">{block.titulo || "Link"}</div>
            {block.descricao && (
              <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">
                {block.descricao}
              </p>
            )}
            <div className="text-[11px] text-primary mt-1.5 truncate inline-flex items-center gap-1">
              {block.content}
              <ExternalLink className="w-3 h-3" />
            </div>
          </div>
        </div>
      </a>
    );
  }
  return null;
}
