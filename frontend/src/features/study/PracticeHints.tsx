import { type CSSProperties, type RefObject } from "react";
import type { LearningAttempt } from "../../shared/api/client";
import { GameIcon, type GameIconName } from "../../shared/ui/GameIcon";
import { ItemIcon } from "../../shared/ui/ItemIcon";
import { championPortraitUrl } from "../matches/format";

type Hint = NonNullable<LearningAttempt["hints"]>[number];
type Stat = NonNullable<Hint["stats"]>[number];
type Group = "magic" | "physical" | "defense" | "utility";

/** Tipo e ícone de cada atributo: a cor agrupa (dano mágico, físico, defesa, utilidade), mas o
 * nome sempre aparece ao lado, então a cor nunca é o único sinal. */
const STAT: Record<string, { group: Group; icon: GameIconName }> = {
  ap: { group: "magic", icon: "sparkle" },
  magic_pen: { group: "magic", icon: "pierce" },
  magic_pen_pct: { group: "magic", icon: "pierce" },
  ad: { group: "physical", icon: "blade" },
  crit: { group: "physical", icon: "crosshair" },
  attack_speed: { group: "physical", icon: "bolt" },
  lethality: { group: "physical", icon: "pierce" },
  armor_pen: { group: "physical", icon: "pierce" },
  armor: { group: "defense", icon: "shield" },
  mr: { group: "defense", icon: "ward" },
  hp: { group: "defense", icon: "heart" },
  haste: { group: "utility", icon: "clock" },
  mana: { group: "utility", icon: "drop" },
  move_speed: { group: "utility", icon: "boot" },
  move_speed_pct: { group: "utility", icon: "boot" },
  heal_shield_power: { group: "utility", icon: "plus" },
};

const TRAITS: { key: "healers" | "tanks" | "hardCc" | "assassins"; icon: GameIconName; one: string; many: string }[] = [
  { key: "healers", icon: "plus", one: "com cura", many: "com cura" },
  { key: "tanks", icon: "shield", one: "tanque", many: "tanques" },
  { key: "hardCc", icon: "lock", one: "controle forte", many: "controles fortes" },
  { key: "assassins", icon: "blade", one: "assassino", many: "assassinos" },
];

function pct(share: number): string {
  return `${Math.round(share * 100)}%`;
}

function ThreatHint({ hint }: { hint: Hint }) {
  const threat = hint.threat;
  return (
    <li className="practice-hint practice-hint--threat">
      <p className="practice-hint__title">
        <GameIcon name="users" size={16} /> Pista 1 · Time inimigo
      </p>
      <ul className="practice-enemies" aria-label="Campeões inimigos">
        {(hint.enemies ?? []).map((enemy) => {
          const url = championPortraitUrl(
            enemy.dataDragonVersion && enemy.imageFile
              ? { dataDragonVersion: enemy.dataDragonVersion, imageFile: enemy.imageFile }
              : null,
          );
          return (
            <li key={enemy.championId} className="practice-enemy">
              {url ? (
                <img className="practice-enemy__portrait" src={url} alt="" width={40} height={40} loading="lazy" />
              ) : (
                <span className="practice-enemy__portrait practice-enemy__portrait--empty" aria-hidden="true">
                  {enemy.name.slice(0, 1)}
                </span>
              )}
              <span className="practice-enemy__name">{enemy.name}</span>
            </li>
          );
        })}
      </ul>
      {threat ? (
        <>
          <div className="practice-damage">
            <p className="practice-damage__labels">
              <span className="practice-damage__label practice-damage__label--magic">
                <GameIcon name="sparkle" size={14} /> Mágico {pct(threat.magicShare)}
              </span>
              <span className="practice-damage__label practice-damage__label--physical">
                Físico {pct(1 - threat.magicShare)} <GameIcon name="blade" size={14} />
              </span>
            </p>
            <div className="practice-damage__bar" aria-hidden="true">
              <span className="practice-damage__magic" style={{ "--share": threat.magicShare } as CSSProperties} />
            </div>
          </div>
          <ul className="practice-chips" aria-label="Traços do time inimigo">
            {TRAITS.filter((trait) => (threat[trait.key] ?? 0) > 0).map((trait) => {
              const count = threat[trait.key] ?? 0;
              return (
                <li key={trait.key} className="practice-chip">
                  <GameIcon name={trait.icon} size={14} />
                  <strong>{count}</strong> {count === 1 ? trait.one : trait.many}
                </li>
              );
            })}
          </ul>
        </>
      ) : null}
    </li>
  );
}

function StatChip({ stat }: { stat: Stat }) {
  const style = STAT[stat.key] ?? { group: "utility" as const, icon: "info" as const };
  return (
    <li className={`practice-stat practice-stat--${style.group}`}>
      <GameIcon name={style.icon} size={14} />
      <strong>
        {stat.value}
        {stat.percent ? "%" : ""}
      </strong>{" "}
      {stat.label}
    </li>
  );
}

type Options = LearningAttempt["options"];
type NameOf = (item: { itemId: number; name?: string | null }) => string;

function ItemHints({ hints, options, name }: { hints: Hint[]; options: Options; name: NameOf }) {
  const most = Math.max(1, ...hints.map((hint) => hint.remainingCost ?? 0));
  return (
    <li className="practice-hint practice-hint--items">
      <p className="practice-hint__title">
        <GameIcon name="coin" size={16} /> Pista 2 · Custo e atributos
      </p>
      <ul className="practice-item-hints">
        {hints.map((hint) => {
          const itemId = hint.itemId ?? 0;
          const cost = hint.remainingCost ?? 0;
          const stats = hint.stats ?? [];
          return (
            <li key={itemId} className="practice-item-hint">
              <span className="practice-item-hint__icon"><ItemIcon itemId={itemId} /></span>
              <div className="practice-item-hint__body">
                <p className="practice-item-hint__name">{name(options.find((option) => option.itemId === itemId) ?? { itemId })}</p>
                <div className="practice-gold">
                  <GameIcon name="coin" size={14} />
                  <span>faltam {cost} de ouro</span>
                  <span className="practice-gold__bar" aria-hidden="true">
                    <span style={{ "--fill": cost / most } as CSSProperties} />
                  </span>
                </div>
                <ul className="practice-stats" aria-label="Atributos">
                  {stats.map((stat) => <StatChip key={stat.key} stat={stat} />)}
                  {stats.length === 0
                    ? (hint.tags ?? []).map((tag) => (
                        <li key={tag} className="practice-stat practice-stat--utility">{tag}</li>
                      ))
                    : null}
                </ul>
              </div>
            </li>
          );
        })}
      </ul>
    </li>
  );
}

/** Pistas do desafio em forma visual (06/12/2026): retratos, divisão do dano e traços do time
 * inimigo; ouro que falta e atributos de cada item como chips. Pista sem dados estruturados
 * (tentativa antiga) continua como texto. */
export function PracticeHints({
  hints,
  options,
  name,
  listRef,
}: {
  hints: Hint[];
  options: Options;
  name: NameOf;
  listRef: RefObject<HTMLUListElement | null>;
}) {
  const threat = hints.filter((hint) => hint.kind === "THREAT");
  const items = hints.filter((hint) => hint.kind === "ITEM" && hint.itemId != null);
  const plain = hints.filter((hint) => !threat.includes(hint) && !items.includes(hint));
  return (
    <ul className="practice-hints" ref={listRef} tabIndex={-1} aria-label="Pistas abertas">
      {threat.map((hint) => <ThreatHint key={hint.text} hint={hint} />)}
      {items.length > 0 ? <ItemHints hints={items} options={options} name={name} /> : null}
      {plain.map((hint) => (
        <li key={hint.text} className="practice-hint practice-hint--text">
          Pista {hint.level}: {hint.text}
        </li>
      ))}
    </ul>
  );
}
