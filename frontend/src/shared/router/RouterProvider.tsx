import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { RouterContext, type Router } from "./context";
import { IN_APP_STATE, entryOrigin } from "./intent";
import { parseRoute, routeToPath, type Route } from "./routes";

interface LocationState {
  pathname: string;
  search: string;
}

function readLocation(): LocationState {
  return { pathname: window.location.pathname, search: window.location.search };
}

/**
 * Mantém a rota atual em sincronia com `window.location` (History API): links e
 * `navigate` usam pushState/replaceState, e voltar/avançar (popstate) atualizam a rota.
 */
export function RouterProvider({ children }: { children: ReactNode }) {
  const [location, setLocation] = useState<LocationState>(readLocation);

  useEffect(() => {
    const onPopState = () => setLocation(readLocation());
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  // O app decide o scroll a cada rota (AppContent); o navegador não deve tentar restaurar
  // a posição antiga de voltar/avançar, que fica inconsistente com conteúdo carregado à parte.
  useEffect(() => {
    if ("scrollRestoration" in window.history) {
      const previous = window.history.scrollRestoration;
      window.history.scrollRestoration = "manual";
      return () => {
        window.history.scrollRestoration = previous;
      };
    }
  }, []);

  const navigate = useCallback((to: string | Route, options?: { replace?: boolean; from?: string }) => {
    const target = typeof to === "string" ? to : routeToPath(to);
    const url = new URL(target, window.location.origin);
    if (url.origin !== window.location.origin) {
      return; // nunca navega para fora da aplicação pelo roteador
    }
    const next = `${url.pathname}${url.search}`;
    const current = `${window.location.pathname}${window.location.search}`;
    // A marca diz que a entrada veio de dentro do app (CC-1218, `intent.ts`). A origem (`from`)
    // vai junto; substituir a entrada (ex.: trocar de aba) mantém a origem que ela já tinha.
    const replacing = Boolean(options?.replace) || next === current;
    const from = options?.from ?? (replacing ? entryOrigin() ?? undefined : undefined);
    const state = from ? { ...IN_APP_STATE, from } : IN_APP_STATE;
    if (replacing) {
      window.history.replaceState(state, "", next);
    } else {
      window.history.pushState(state, "", next);
    }
    setLocation({ pathname: url.pathname, search: url.search });
  }, []);

  const value = useMemo<Router>(
    () => ({
      route: parseRoute(location.pathname, location.search),
      href: `${location.pathname}${location.search}`,
      navigate,
    }),
    [location, navigate],
  );

  return <RouterContext.Provider value={value}>{children}</RouterContext.Provider>;
}
