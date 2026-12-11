import { useEffect, useId, useRef, useState, type FocusEvent, type KeyboardEvent } from "react";
import { api, type PlayerProfile } from "../../shared/api/client";
import { Link } from "../../shared/router/Link";
import { routeToPath } from "../../shared/router/routes";
import { GameIcon } from "../../shared/ui/GameIcon";
import { betterRank, emblemSrc, isTier, profileIconUrl, rankTitle } from "../ranked/tiers";
import { useAuth } from "./authContext";
import "./account-menu.css";

const CLOSE_MS = 100;

/**
 * Menu da conta no topo (10/12/2026), no lugar do chip do perfil + nome solto + "Sair": um botão
 * com o retrato e o Riot ID (ou a inicial e o nome, sem conta Riot vinculada) que abre um menu com
 * o cabeçalho da conta, "Meu perfil de jogador", "Minha conta" e "Sair". Padrão menu button (APG):
 * Enter/Espaço/↓ abrem no primeiro item, ↑/↓/Home/End andam, Esc fecha e devolve o foco.
 */
export function AccountMenu() {
  const { user, signOut } = useAuth();
  const menuId = useId();
  const [profile, setProfile] = useState<PlayerProfile | null>(null);
  const [broken, setBroken] = useState(false);
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const closingTimer = useRef<number | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    api.getOwnPlayer(controller.signal).then((own) => setProfile(own.profile ?? null)).catch(() => undefined);
    return () => controller.abort();
  }, []);
  useEffect(() => () => {
    if (closingTimer.current !== null) window.clearTimeout(closingTimer.current);
  }, []);

  const items = () => [...(menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
  useEffect(() => {
    if (open) items()[0]?.focus();
  }, [open]);

  if (!user) return null;

  const rank = profile ? betterRank(profile.solo, profile.flex) : null;
  const tier = rank?.state === "READY" && isTier(rank.tier) ? rank.tier : null;
  const rankText = tier ? `${rankTitle(tier, rank?.division)} · ${rank?.leaguePoints ?? 0} PDL` : rank ? "Sem classificação" : "Elo não observado";
  const icon = profile && !broken ? profileIconUrl(profile) : null;
  const displayName = user.name ?? user.email;
  const initial = (profile?.gameName ?? displayName).trim().charAt(0).toUpperCase() || "?";
  const label = profile
    ? `Conta: ${profile.gameName}#${profile.tagLine}, ${rankText}`
    : `Conta: ${displayName}`;

  function show() {
    if (closingTimer.current !== null) window.clearTimeout(closingTimer.current);
    setClosing(false);
    setOpen(true);
  }

  function hide(returnFocus = true) {
    setOpen(false);
    setClosing(true);
    if (closingTimer.current !== null) window.clearTimeout(closingTimer.current);
    closingTimer.current = window.setTimeout(() => {
      setClosing(false);
      closingTimer.current = null;
    }, CLOSE_MS);
    if (returnFocus) button.current?.focus();
  }

  function onButtonKey(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      show();
    }
  }

  function onMenuKey(event: KeyboardEvent<HTMLDivElement>) {
    const list = items();
    const index = list.indexOf(document.activeElement as HTMLElement);
    const go = (next: number) => list[(next + list.length) % list.length]?.focus();
    if (event.key === "ArrowDown") { event.preventDefault(); go(index + 1); }
    else if (event.key === "ArrowUp") { event.preventDefault(); go(index - 1); }
    else if (event.key === "Home") { event.preventDefault(); go(0); }
    else if (event.key === "End") { event.preventDefault(); go(list.length - 1); }
    else if (event.key === "Escape") { event.preventDefault(); hide(); }
    else if (event.key === "Tab") hide(false);
  }

  function onBlur(event: FocusEvent<HTMLDivElement>) {
    if (open && !event.currentTarget.contains(event.relatedTarget as Node | null)) hide(false);
  }

  return (
    <div className={open ? "account-menu is-open" : "account-menu"} onBlur={onBlur}>
      <button
        ref={button}
        type="button"
        className="account-menu__button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={label}
        onClick={() => (open ? hide() : show())}
        onKeyDown={onButtonKey}
      >
        <span className="account-menu__avatar">
          {icon ? <img src={icon} alt="" width="32" height="32" onError={() => setBroken(true)} /> : <span aria-hidden="true">{initial}</span>}
        </span>
        <span className="account-menu__text">
          <span className="account-menu__name">{profile ? profile.gameName : displayName}</span>
          {profile ? (
            <span className="account-menu__rank" data-tier={tier ?? "NONE"}>
              {tier ? <img src={emblemSrc(tier)} alt="" width="14" height="14" /> : null}
              {rankText}
            </span>
          ) : (
            <span className="account-menu__rank" data-tier="NONE">Conta Riot não vinculada</span>
          )}
        </span>
        <GameIcon name="chevron" size={14} className="account-menu__chevron" />
      </button>
      {open || closing ? (
        <div
          ref={menu}
          id={menuId}
          role="menu"
          aria-label="Conta"
          aria-hidden={open ? undefined : true}
          inert={!open}
          className={open ? "account-menu__panel" : "account-menu__panel is-closing"}
          onKeyDown={onMenuKey}
        >
          <div className="account-menu__head" role="none">
            <span className="account-menu__avatar account-menu__avatar--large">
              {icon ? <img src={icon} alt="" width="44" height="44" /> : <span aria-hidden="true">{initial}</span>}
            </span>
            <span className="account-menu__head-text">
              {profile ? (
                <strong>{profile.gameName}<span className="account-menu__tag">#{profile.tagLine}</span></strong>
              ) : (
                <strong>{displayName}</strong>
              )}
              {profile ? (
                <span className="account-menu__rank" data-tier={tier ?? "NONE"}>
                  {tier ? <img src={emblemSrc(tier)} alt="" width="14" height="14" /> : null}
                  {rankText} · BR1
                </span>
              ) : null}
              <span className="account-menu__email">{user.email}</span>
            </span>
          </div>
          <div className="account-menu__sep" role="separator" />
          {profile ? (
            <Link
              role="menuitem"
              tabIndex={-1}
              className="account-menu__item"
              to={routeToPath({ name: "player", gameName: profile.gameName, tagLine: profile.tagLine })}
              onClick={() => hide(false)}
            >
              <GameIcon name="chart" size={16} /> Meu perfil de jogador
            </Link>
          ) : null}
          <Link role="menuitem" tabIndex={-1} className="account-menu__item" to="/conta" onClick={() => hide(false)}>
            <GameIcon name={profile ? "lock" : "plus"} size={16} /> {profile ? "Minha conta" : "Vincular conta Riot"}
          </Link>
          <div className="account-menu__sep" role="separator" />
          <button
            type="button"
            role="menuitem"
            tabIndex={-1}
            className="account-menu__item account-menu__item--out"
            disabled={leaving}
            onClick={() => {
              setLeaving(true);
              void signOut().finally(() => setLeaving(false));
            }}
          >
            <GameIcon name="arrow" size={16} /> {leaving ? "Saindo…" : "Sair"}
          </button>
        </div>
      ) : null}
    </div>
  );
}
