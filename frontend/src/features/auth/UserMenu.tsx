import "./auth.css";
import { useRouter } from "../../shared/router/context";
import { Link } from "../../shared/router/Link";
import { loginPath } from "../../shared/router/routes";
import { useAuth } from "./authContext";

/** Sem sessão e com contas ativas: Entrar e Criar conta no topo (voltando à página atual). Com
 * sessão, quem aparece é o menu da conta (AccountMenu); numa instalação sem login exigido, nada. */
export function UserMenu() {
  const { user, authRequired } = useAuth();
  const { href, route } = useRouter();
  if (user || !authRequired) return null;
  const next = route.name === "home" ? null : href;
  return (
    <div className="user-menu user-menu--anonymous">
      <Link to={loginPath(next)} className="button button--secondary user-menu__out">Entrar</Link>
      <Link to={loginPath(next, "register")} className="button user-menu__out">Criar conta</Link>
    </div>
  );
}
