import { useEffect, useId, useRef, useState } from "react";
import {
  api,
  journalExportUrl,
  type JournalEntry,
  type JournalFilters,
  type JournalGrade,
  type JournalPage,
  type JournalThemeCode,
  type ObjectivePriority,
} from "../../shared/api/client";
import { Link } from "../../shared/router/Link";
import { ErrorNotice } from "../../shared/ui/ErrorNotice";
import { Select } from "../../shared/ui/Select";
import { GameIcon } from "../../shared/ui/GameIcon";
import { ConfirmDialog } from "../../shared/ui/ConfirmDialog";
import { EntryCard } from "./JournalEntryCard";
import { PERIODS } from "./journalText";
import { SkeletonList } from "../../shared/ui/Skeleton";

const PAGE_SIZE = 20;
const EMPTY: JournalFilters = {};

function activeCount(filters: JournalFilters): number {
  return [filters.champion, filters.objective, filters.grade, filters.theme, filters.days, filters.q?.trim()].filter(Boolean).length;
}

/** Busca, filtros (pelas facetas do diário inteiro), lista e ações de exportar e apagar. */
export function JournalEntries({ onEntries }: { onEntries?: (count: number) => void }) {
  const searchId = useId();
  const [filters, setFilters] = useState<JournalFilters>(EMPTY);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState<JournalPage | null>(null);
  const [items, setItems] = useState<JournalEntry[]>([]);
  // O que já chegou (ou falhou) para cada combinação de filtros: "carregando" é a diferença.
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [erasing, setErasing] = useState<JournalEntry | "all" | null>(null);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const [showFilters, setShowFilters] = useState(false);
  const listHeading = useRef<HTMLHeadingElement>(null);
  const key = `${JSON.stringify(filters)}#${reload}`;
  const loading = loadingMore || loadedKey !== key;

  // A busca espera a pessoa parar de digitar.
  useEffect(() => {
    const timer = window.setTimeout(() => setFilters((current) => ((current.q ?? "") === query ? current : { ...current, q: query })), 300);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    const controller = new AbortController();
    api
      .listJournal({ ...filters, limit: PAGE_SIZE, offset: 0 }, controller.signal)
      .then((next) => {
        setPage(next);
        setItems(next.items);
        setError(null);
        setLoadedKey(key);
        onEntries?.(next.entries);
      })
      .catch((caught) => {
        if (controller.signal.aborted) return;
        setError(caught);
        setLoadedKey(key);
      });
    return () => controller.abort();
  }, [filters, key, onEntries]);

  async function more() {
    setLoadingMore(true);
    try {
      const next = await api.listJournal({ ...filters, limit: PAGE_SIZE, offset: items.length });
      setItems((current) => [...current, ...next.items]);
      setPage(next);
    } catch (caught) {
      setError(caught);
    } finally {
      setLoadingMore(false);
    }
  }

  async function confirmErase() {
    if (erasing === null) return;
    setBusy(true);
    try {
      if (erasing === "all") await api.eraseJournal();
      else await api.eraseJournalEntry(erasing.attemptId);
      setErasing(null);
      setReload((value) => value + 1);
      listHeading.current?.focus();
    } catch (caught) {
      setError(caught);
      setErasing(null);
    } finally {
      setBusy(false);
    }
  }

  function set<K extends keyof JournalFilters>(key: K, value: JournalFilters[K]) {
    setFilters((current) => ({ ...current, [key]: value || null }));
  }

  const facets = page?.facets;
  const count = activeCount({ ...filters, q: query });
  const total = page?.total ?? 0;
  const diaryEmpty = page !== null && page.entries === 0;

  return (
    <div className="journal-entries">
      {diaryEmpty ? (
        <div className="journal-empty surface surface--pad">
          <GameIcon name="book" size={28} />
          <h3>Seu diário começa no primeiro desafio</h3>
          <p>
            Ao responder um desafio, o seu porquê e a reflexão de depois vêm para cá, com o momento da partida.
            Abra uma decisão no Histórico para começar.
          </p>
          <Link to="/historico" className="button">Ir ao Histórico</Link>
        </div>
      ) : (
        <>
          <div className="journal-toolbar" role="search" aria-label="Buscar e filtrar o diário">
            <div className="journal-search">
              <label htmlFor={searchId} className="sr-only">Buscar no diário</label>
              <input
                id={searchId}
                type="search"
                value={query}
                maxLength={100}
                placeholder="Buscar no diário"
                onChange={(event) => setQuery(event.target.value)}
              />
              <button
                type="button"
                className="journal-filters-toggle"
                aria-expanded={showFilters}
                aria-controls="journal-filters"
                onClick={() => setShowFilters((value) => !value)}
              >
                Filtros{activeCount(filters) ? ` (${activeCount(filters)})` : ""}
              </button>
            </div>
            <div id="journal-filters" className={showFilters ? "journal-filters is-open" : "journal-filters"}>
              <label className="journal-filter">
                <span>Campeão</span>
                <Select icon="sword" active={filters.champion != null} wrapperClassName="journal-filter__select" value={filters.champion ?? ""} onChange={(event) => set("champion", event.target.value ? Number(event.target.value) : null)}>
                  <option value="">Todos</option>
                  {facets?.champions.map((c) => <option key={c.championId} value={c.championId}>{c.name} ({c.count})</option>)}
                </Select>
              </label>
              <label className="journal-filter">
                <span>Objetivo</span>
                <Select icon="target" active={filters.objective != null} wrapperClassName="journal-filter__select" value={filters.objective ?? ""} onChange={(event) => set("objective", (event.target.value || null) as ObjectivePriority | null)}>
                  <option value="">Todos</option>
                  {facets?.objectives.map((o) => <option key={o.value} value={o.value}>{o.label} ({o.count})</option>)}
                </Select>
              </label>
              <label className="journal-filter">
                <span>Nota</span>
                <Select icon="star" active={filters.grade != null} wrapperClassName="journal-filter__select" value={filters.grade ?? ""} onChange={(event) => set("grade", (event.target.value || null) as JournalGrade | null)}>
                  <option value="">Todas</option>
                  {facets?.grades.map((g) => <option key={g.value} value={g.value}>{g.label} ({g.count})</option>)}
                </Select>
              </label>
              <label className="journal-filter">
                <span>Tema</span>
                <Select icon="flame" active={filters.theme != null} wrapperClassName="journal-filter__select" value={filters.theme ?? ""} onChange={(event) => set("theme", (event.target.value || null) as JournalThemeCode | null)}>
                  <option value="">Todos</option>
                  {facets?.themes.map((t) => <option key={t.value} value={t.value}>{t.label} ({t.count})</option>)}
                </Select>
              </label>
              <label className="journal-filter">
                <span>Período</span>
                <Select icon="clock" active={filters.days != null} wrapperClassName="journal-filter__select" value={filters.days ?? ""} onChange={(event) => set("days", event.target.value ? Number(event.target.value) : null)}>
                  <option value="">Tudo</option>
                  {PERIODS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
                </Select>
              </label>
            </div>
          </div>

          <div className="journal-listhead">
            <h3 ref={listHeading} tabIndex={-1} className="journal-listhead__title" aria-live="polite">
              {page === null ? "Carregando o diário…" : count ? `${total} de ${page.entries} entradas` : `${total} ${total === 1 ? "entrada" : "entradas"}`}
            </h3>
            {count ? (
              <button type="button" className="journal-link" onClick={() => { setFilters(EMPTY); setQuery(""); }}>
                Limpar filtros ({count})
              </button>
            ) : null}
            <div className="journal-listhead__actions">
              <a className="button button--secondary journal-action" href={journalExportUrl({ ...filters, q: query })} download="diario-riftlab.md">
                Baixar em Markdown
              </a>
              <button type="button" className="button button--secondary journal-action" onClick={() => window.print()}>
                Imprimir ou salvar PDF
              </button>
              <button type="button" className="journal-link journal-link--danger" onClick={() => setErasing("all")}>
                Apagar o diário
              </button>
            </div>
          </div>

          {error ? <ErrorNotice error={error} onRetry={() => setReload((value) => value + 1)} /> : null}

          {page === null && !error ? <SkeletonList label="Carregando as entradas…" rows={4} /> : null}
          {page !== null && total === 0 && !loading ? (
            <p className="journal-none">Nenhuma entrada com esses filtros.</p>
          ) : null}

          <div className="journal-print">
            <p className="journal-print__title">Diário do RiftLab</p>
            <ul className="journal-list">
              {items.map((entry) => (
                <li key={entry.attemptId}>
                  <EntryCard
                    entry={entry}
                    onChange={(next) => setItems((current) => current.map((e) => (e.attemptId === next.attemptId ? next : e)))}
                    onErase={setErasing}
                  />
                </li>
              ))}
            </ul>
          </div>

          {items.length < total ? (
            <button type="button" className="button button--secondary journal-more" disabled={loading} onClick={() => void more()}>
              Mostrar mais ({total - items.length})
            </button>
          ) : null}
        </>
      )}

      <ConfirmDialog
        open={erasing !== null}
        title={erasing === "all" ? "Apagar o diário inteiro?" : "Apagar esta entrada?"}
        body={
          erasing === "all"
            ? "Seus porquês, reflexões e notas somem de todas as entradas. O XP que você já ganhou fica. Não dá para desfazer."
            : "O porquê, a reflexão e as notas desta entrada somem. O XP que você já ganhou fica. Não dá para desfazer."
        }
        confirmLabel={erasing === "all" ? "Apagar tudo" : "Apagar entrada"}
        busy={busy}
        onConfirm={() => void confirmErase()}
        onCancel={() => setErasing(null)}
      />
    </div>
  );
}
