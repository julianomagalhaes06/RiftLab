import { createContext, useContext } from "react";
import type { Route } from "./routes";

export interface Router {
  route: Route;
  /** Caminho + query atuais (ex.: "/matches/DEMO-0008?participant=1"). */
  href: string;
  /** `from`: de qual área a pessoa veio (ex.: "painel"), guardado no histórico da entrada. */
  navigate(to: string | Route, options?: { replace?: boolean; from?: string }): void;
}

export const RouterContext = createContext<Router | null>(null);

export function useRouter(): Router {
  const router = useContext(RouterContext);
  if (router === null) {
    throw new Error("useRouter fora de <RouterProvider>.");
  }
  return router;
}

export function useRoute(): Route {
  return useRouter().route;
}
