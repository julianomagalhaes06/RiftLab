import { useEffect, useId, useMemo, useRef, useState } from "react";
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
import { Menu } from "../../shared/ui/Menu";
import { SkeletonList } from "../../shared/ui/Skeleton";
import { localDayKey, mondayOf, relativeWeekLabel } from "../study/evolution";
import { EntryCard } from "./JournalEntryCard";
import { PERIODS } from "./journalText";

const PAGE_SIZE = 20;
const EMPTY: JournalFilters = {};

function activeCount(filters: JournalFilters): number {
  return [filters.champion, filters.objective, filters.grade, filters.theme, filters.days, filters.q?.trim()].filter(Boolean).length;
}

function moreCount(filters: JournalFilters): number {
  return [filters.champion, filters.objective, filters.theme, filters.days].filter(Boolean).length;
}

/** Entradas agrupadas pela semana em que a decisão foi estudada (a lista já vem da mais nova). */
function byWeek(items: JournalEntry[]): Array<{ key: string; label: string; items: JournalEntry[] }> {
  const groups: Array<{ key: string; label: string; items: JournalEntry[] }> = [];
  for (const entry of items) {
    const key = localDayKey(mondayOf(new Date(entry.createdAt)));
    const last = groups.at(-1);
    if (last?.key === key) last.items.push(entry);
    else groups.push({ key, label: relativeWeekLabel(key), items: [entry] });
  }
  return groups;
}

/** Busca, filtros (pelas facetas do diário inteiro), lista por semana e ações de exportar e
 * apagar (13/12/2026: nota como seletor sempre à vista; o resto em "Mais filtros"; exportar num
 * menu; apagar o diário no fim da página, longe das ações do dia a dia). */
export function JournalEntries({ onEntries, revision = 0 }: { onEntries?: (count: number) => void; revision?: number }) {
  const searchId = useId();
  const moreId = useId();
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
  const [showMore, setShowMore] = useState(false);
  const listHeading = useRef<HTMLHeadingElement>(null);
  const key = `${JSON.stringify(filters)}#${reload}#${revision}`;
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

  function set<K extends keyof JournalFilters>(name: K, value: JournalFilters[K]) {
    setFilters((current) => ({ ...current, [name]: value || null }));
  }

  const facets = page?.facets;
  const count = activeCount({ ...filters, q: query });
  const extra = moreCount(filters);
  const total = page?.total ?? 0;
  const diaryEmpty = page !== null && page.entries === 0;
  const groups = useMemo(() => byWeek(items), [items]);

  // Filtros ativos de "Mais filtros", em fichas que se removem com um toque.
  const chips: Array<{ key: keyof JournalFilters; label: string }> = [];
  if (filters.champion != null) {
    chips.push({ key: "champion", label: `Campeão: ${facets?.champions.find((c) => c.championId === filters.champion)?.name ?? filters.champion}` });
  }
  if (filters.objective != null) {
    chips.push({ key: "objective", label: `Objetivo: ${facets?.objectives.find((o) => o.value === filters.objective)?.label ?? filters.objective}` });
  }
  if (filters.theme != null) {
    chips.push({ key: "theme", label: `Tema: ${facets?.themes.find((t) => t.value === filters.theme)?.label ?? filters.theme}` });
  }
  if (filters.days != null) {
    chips.push({ key: "days", label: PERIODS.find((p) => p.value === filters.days)?.label ?? `${filters.days} dias` });
  }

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
            <div className="journal-toolbar__row">
              <div className="journal-search">
                <label htmlFor={searchId} className="sr-only">Buscar no diário</label>
                <GameIcon name="search" size={16} className="journal-search__icon" />
                <input
                  id={searchId}
                  type="search"
                  value={query}
                  maxLength={100}
                  placeholder="Buscar no diário"
                  onChange={(event) => setQuery(event.target.value)}
                />
              </div>
              <button
                type="button"
                className="button button--secondary journal-more-filters"
                aria-expanded={showMore}
                aria-controls={moreId}
                aria-label={extra ? `Mais filtros (${extra})` : "Mais filtros"}
                onClick={() => setShowMore((value) => !value)}
              >
                <GameIcon name="sliders" size={16} />
                <span className="journal-more-filters__text">Mais filtros</span>
                {extra ? <span className="journal-more-filters__count">{` (${extra})`}</span> : null}
                <GameIcon name="chevron" size={14} className="journal-more-filters__chevron" />
              </button>
            </div>
            <div className="segmented journal-grades" role="group" aria-label="Nota">
              <button type="button" aria-pressed={filters.grade == null} onClick={() => set("grade", null)}>Todas</button>
              {facets?.grades.map((g) => (
                <button
                  key={g.value}
                  type="button"
                  aria-pressed={filters.grade === g.value}
                  onClick={() => set("grade", (filters.grade === g.value ? null : g.value) as JournalGrade | null)}
                >
                  {g.label} <span className="journal-grades__count">{g.count}</span>
                </button>
              ))}
            </div>
            <div id={moreId} className="journal-filters" hidden={!showMore}>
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
            {chips.length ? (
              <ul className="journal-chips" aria-label="Filtros ativos">
                {chips.map((chip) => (
                  <li key={chip.key}>
                    <button type="button" className="journal-chip" onClick={() => set(chip.key, null)} aria-label={`Remover filtro ${chip.label}`}>
                      {chip.label}
                      <GameIcon name="close" size={12} />
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>

          <div className="journal-listhead">
            <h3 ref={listHeading} tabIndex={-1} className="journal-listhead__title" aria-live="polite">
              {page === null ? "Carregando o diário…" : count ? `${total} de ${page.entries} entradas` : `${total} ${total === 1 ? "entrada" : "entradas"}`}
            </h3>
            {count ? (
              <button type="button" className="journal-clear" onClick={() => { setFilters(EMPTY); setQuery(""); }}>
                Limpar filtros ({count})
              </button>
            ) : null}
            <Menu
              label="Exportar"
              icon="download"
              className="journal-listhead__export"
              items={[
                { label: "Baixar em Markdown", icon: "download", href: journalExportUrl({ ...filters, q: query }), download: "diario-riftlab.md" },
                { label: "Imprimir ou salvar PDF", icon: "printer", onSelect: () => window.print() },
              ]}
            />
          </div>

          {error ? <ErrorNotice error={error} onRetry={() => setReload((value) => value + 1)} /> : null}

          {page === null && !error ? <SkeletonList label="Carregando as entradas…" rows={4} /> : null}
          {page !== null && total === 0 && !loading ? (
            <div className="journal-none">
              <p>Nenhuma entrada com esses filtros.</p>
              <button type="button" className="button button--secondary" onClick={() => { setFilters(EMPTY); setQuery(""); }}>Limpar filtros</button>
            </div>
          ) : null}

          <div className="journal-print">
            <p className="journal-print__title">Diário do RiftLab</p>
            {groups.map((group) => (
              <section key={group.key} className="journal-week" aria-labelledby={`journal-week-${group.key}`}>
                <h3 id={`journal-week-${group.key}`} className="journal-week__title">{group.label}</h3>
                <ul className="journal-list">
                  {group.items.map((entry) => (
                    <li key={entry.attemptId}>
                      <EntryCard
                        entry={entry}
                        onChange={(next) => setItems((current) => current.map((e) => (e.attemptId === next.attemptId ? next : e)))}
                        onErase={setErasing}
                      />
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>

          {items.length < total ? (
            <button type="button" className="button button--secondary journal-more" disabled={loading} onClick={() => void more()}>
              Mostrar mais ({total - items.length})
            </button>
          ) : null}

          {page !== null && page.entries > 0 ? (
            <div className="journal-manage">
              <p>Apagar o diário remove os seus porquês, reflexões e notas de todas as entradas. O XP fica.</p>
              <button type="button" className="button button--secondary journal-manage__erase" onClick={() => setErasing("all")}>
                <GameIcon name="trash" size={16} /> Apagar o diário
              </button>
            </div>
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
