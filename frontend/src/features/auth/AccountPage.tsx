import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { ConfirmDialog } from "../../shared/ui/ConfirmDialog";
import { api, type RiotLinkState } from "../../shared/api/client";
import { isApiError } from "../../shared/api/errors";
import { messageForCode } from "../../shared/api/messages";
import { parseRiotId } from "../../shared/router/routes";
import { useAuth } from "./authContext";
import "./auth.css";

/** A Riot leva alguns minutos para mostrar o ícone novo: a tela confere sozinha, sem gastar cota
 * com cliques repetidos (cada conferência são 2 chamadas). Prazo do desafio: 20 min. */
const AUTO_CHECK_MS = 30_000;
const AUTO_CHECK_MIN_GAP_MS = 10_000;
/** Respostas que não encerram a conferência automática: ainda não apareceu, ou falha passageira. */
const KEEP_CHECKING = new Set(["ICON_MISMATCH", "RIOT_RATE_LIMITED", "UPSTREAM_UNAVAILABLE"]);

const iconUrl = (version: string | null, icon: number) =>
  version ? `https://ddragon.leagueoflegends.com/cdn/${version}/img/profileicon/${icon}.png` : null;

const clock = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "";

function PanelHead({ email, lead }: { email?: string; lead: string }) {
  return (
    <header className="account-panel__head">
      <span className="account-panel__badge" aria-hidden="true">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" />
        </svg>
      </span>
      <h2 id="account-heading">Minha conta</h2>
      {email ? <p className="account-panel__email" title={email}>{email}</p> : null}
      <p className="muted">{lead}</p>
    </header>
  );
}

/** Conta local e vínculo da conta Riot pelo desafio do ícone (Sprint 2, #12). */
export function AccountPage() {
  const { user } = useAuth();
  const [link, setLink] = useState<RiotLinkState | null>(null);
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState<string | null>(null);
  const [riotId, setRiotId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Desvincular pede confirmação: tira as partidas da conta do Painel e do Histórico.
  const [confirmUnlink, setConfirmUnlink] = useState(false);
  const inputId = useId();
  const errorId = useId();
  const checking = useRef(false);
  const lastCheck = useRef(0);
  // Conferência automática encerrada para este desafio (prazo vencido, erro permanente).
  const [stoppedFor, setStoppedFor] = useState<string | null>(null);
  const challenge = link?.state === "PENDING" ? (link.expiresAt ?? null) : null;
  const autoChecking = challenge !== null && stoppedFor !== challenge;

  useEffect(() => {
    if (!user) return;
    const controller = new AbortController();
    api.getRiotLink(controller.signal).then(setLink).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    api.getCatalogCurrent(controller.signal).then((catalog) => setVersion(catalog.dataDragonVersion ?? null)).catch(() => undefined);
    return () => controller.abort();
  }, [user]);

  // Desafio em andamento: confere a cada 30 s. Com a aba oculta, espera, e confere ao voltar.
  useEffect(() => {
    if (!autoChecking) return;
    const controller = new AbortController();
    const check = () => {
      if (document.hidden || checking.current) return;
      checking.current = true;
      lastCheck.current = Date.now();
      api.verifyRiotLink(controller.signal)
        .then((next) => {
          setError(null);
          setLink(next);
        })
        .catch((caught: unknown) => {
          if (controller.signal.aborted) return;
          if (!isApiError(caught) || KEEP_CHECKING.has(caught.code)) return;
          setStoppedFor(challenge);
          setError(messageForCode(caught.code));
        })
        .finally(() => {
          checking.current = false;
        });
    };
    const onVisible = () => {
      if (!document.hidden && Date.now() - lastCheck.current >= AUTO_CHECK_MIN_GAP_MS) check();
    };
    lastCheck.current = Date.now();
    const timer = window.setInterval(check, AUTO_CHECK_MS);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      controller.abort();
    };
  }, [autoChecking, challenge]);

  function verifyNow() {
    if (checking.current) return; // a conferência automática já está a caminho
    checking.current = true;
    lastCheck.current = Date.now();
    void run(() => api.verifyRiotLink()).finally(() => {
      checking.current = false;
    });
  }

  async function run(action: () => Promise<RiotLinkState | void>) {
    setBusy(true);
    setError(null);
    try {
      const next = await action();
      setLink(next ?? { state: "NONE" });
    } catch (caught) {
      setError(isApiError(caught) ? messageForCode(caught.code) : "Não foi possível concluir agora. Tente de novo.");
    } finally {
      setBusy(false);
    }
  }

  function start(event: FormEvent) {
    event.preventDefault();
    const parsed = parseRiotId(riotId);
    if (!parsed) {
      setError("Informe o Riot ID no formato Nome#TAG.");
      return;
    }
    void run(() => api.startRiotLink(parsed.gameName, parsed.tagLine));
  }

  if (!user) {
    return (
      <section className="area-page account-page" aria-labelledby="account-heading">
        <div className="account-panel surface surface--rank brackets">
          <PanelHead lead="Este ambiente não usa contas locais. A conta Riot vem da configuração da instalação." />
        </div>
      </section>
    );
  }

  const icon = link?.state === "PENDING" && link.iconId != null ? link.iconId : null;
  const iconSrc = icon != null ? iconUrl(version, icon) : null;
  return (
    <section className="area-page account-page" aria-labelledby="account-heading">
      <div className="account-panel surface surface--rank brackets">
        <PanelHead
          email={user.email}
          lead={link?.state === "LINKED"
            ? "O Painel e o Histórico usam as partidas desta conta Riot."
            : "Vincule sua conta Riot para que o Painel e o Histórico usem as suas partidas."}
        />
      <div className="account-card" aria-live="polite">
        {failed ? <p role="alert">Não foi possível consultar o vínculo agora.</p>
          : !link ? <p role="status">Carregando o vínculo…</p>
          : link.state === "LINKED" ? <>
            <div className="account-linked">
              <span className="chip chip--win">Vinculada</span>
              <h3>Conta Riot vinculada</h3>
              <p className="account-card__riot">{link.gameName}<span>#{link.tagLine}</span></p>
              <p className="muted">Vinculada em {new Date(link.linkedAt ?? "").toLocaleString("pt-BR")}.</p>
            </div>
            <button type="button" className="button button--secondary" disabled={busy} onClick={() => setConfirmUnlink(true)}>
              {busy ? "Desvinculando…" : "Desvincular conta"}
            </button>
            <ConfirmDialog
              open={confirmUnlink}
              title="Desvincular a conta Riot?"
              body={`O Painel e o Histórico deixam de usar as partidas de ${link.gameName}#${link.tagLine}. As partidas importadas, as análises e o diário continuam guardados. Para vincular de novo, você vai precisar comprovar a conta trocando o ícone de perfil.`}
              confirmLabel={busy ? "Desvinculando…" : "Desvincular"}
              busy={busy}
              onCancel={() => setConfirmUnlink(false)}
              onConfirm={() => {
                setConfirmUnlink(false);
                void run(async () => { await api.unlinkRiot(); });
              }}
            />
          </> : link.state === "PENDING" && icon != null ? <>
            <h3>Comprove que a conta é sua</h3>
            <ol className="account-steps">
              <li>No cliente do League of Legends, troque o ícone de perfil de <strong>{link.gameName}#{link.tagLine}</strong> para o ícone abaixo.</li>
              <li>Deixe esta página aberta até as {clock(link.expiresAt)}: o vínculo é concluído assim que a Riot mostrar o ícone novo.</li>
            </ol>
            <figure className="account-icon">
              {iconSrc ? <img src={iconSrc} alt={`Ícone de perfil número ${icon}`} width={96} height={96} referrerPolicy="no-referrer" /> : null}
              <figcaption>Ícone inicial nº {icon}</figcaption>
            </figure>
            {autoChecking ? (
              <p className="account-auto">
                <span className="account-auto__spinner" aria-hidden="true" />
                <span>Conferindo sozinho a cada 30 segundos. A Riot pode levar alguns minutos para atualizar o ícone.</span>
              </p>
            ) : null}
            <div className="account-actions">
              <button type="button" className="button" disabled={busy} onClick={verifyNow}>
                {busy ? "Verificando…" : "Verificar agora"}
              </button>
              <button type="button" className="button button--secondary" disabled={busy}
                onClick={() => void run(() => api.startRiotLink(link.gameName ?? "", link.tagLine ?? ""))}>
                Pedir outro ícone
              </button>
            </div>
          </> : <>
            <h3>Vincular conta Riot</h3>
            <p className="muted">Sem o login da Riot, a posse da conta é comprovada pela troca temporária do ícone de perfil. Depois de vincular, você pode voltar ao ícone que preferir.</p>
            <ol className="account-steps account-steps--preview">
              <li>Informe seu Riot ID abaixo.</li>
              <li>Troque seu ícone de perfil, no cliente do League of Legends, para o ícone que a Riot sortear.</li>
              <li>Deixe esta página aberta: o vínculo se completa sozinho assim que o ícone novo aparecer.</li>
            </ol>
            <form className="form" onSubmit={start} noValidate>
              <label htmlFor={inputId} className="form__label">Riot ID (Nome#TAG)</label>
              <input id={inputId} className="form__input" value={riotId} placeholder="Nome#BR1" autoComplete="off" spellCheck={false}
                onChange={(event) => setRiotId(event.target.value)} aria-invalid={error !== null} aria-describedby={error ? errorId : undefined} />
              <button type="submit" className="button" disabled={busy}>{busy ? "Consultando…" : "Pedir ícone"}</button>
            </form>
          </>}
        {error ? <p id={errorId} className="form__error" role="alert">{error}</p> : null}
      </div>
      </div>
    </section>
  );
}
