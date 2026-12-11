import type { ChampionBuilds } from "../shared/api/client";

const portrait = (name: string, imageFile = `${name}.png`) => ({ name, dataDragonVersion: "16.23.1", imageFile });

export function championBuilds(overrides: Partial<ChampionBuilds> = {}): ChampionBuilds {
  return {
    referenceVersion: "16.23-solo-v1", patch: "16.23", queueId: 420, dataDragonVersion: "16.23.1", matches: 5390,
    champions: [
      { championId: 22, champion: portrait("Ashe"), matches: 382, roles: [{ role: "BOTTOM", matches: 382 }] },
      { championId: 145, champion: portrait("Kai'Sa", "Kaisa.png"), matches: 967, roles: [{ role: "BOTTOM", matches: 967 }] },
      { championId: 10, champion: portrait("Kayle"), matches: 170, roles: [{ role: "TOP", matches: 140 }, { role: "MIDDLE", matches: 30 }] },
      { championId: 64, champion: portrait("Lee Sin", "LeeSin.png"), matches: 678, roles: [{ role: "JUNGLE", matches: 678 }] },
      { championId: 950, champion: portrait("Zaahen"), matches: 0, roles: [] },
    ],
    championId: 22, role: "BOTTOM", status: "AVAILABLE", minSupport: 20,
    build: {
      role: "BOTTOM", matches: 382, skillsN: 358,
      skillOrders: [{ order: "W>Q>E", count: 335 }, { order: "Q>W>E", count: 22 }],
      steps: [
        { ordinal: 1, itemId: 3031, name: "Infinity Edge", count: 219, n: 341, alternatives: [{ itemId: 6672, name: "Kraken Slayer", count: 56 }] },
        { ordinal: 2, itemId: 3046, name: "Phantom Dancer", count: 232, n: 308, alternatives: [] },
        { ordinal: 3, itemId: 3036, name: "Lord Dominik's Regards", count: 152, n: 243, alternatives: [] },
      ],
    },
    ...overrides,
  };
}
